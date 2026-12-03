const express = require('express');
const crypto = require('crypto');
const Order = require('../models/Order');
const {
  getMpesaConfig,
  normalizeKenyanPhone,
  initiateStkPush,
  queryStkPushStatus,
  mapDarajaResultMessage
} = require('../services/mpesa');
const { sendOrderStatusEmail } = require('../services/email');

const router = express.Router();

function extractCallbackMetadata(items = []) {
  const map = {};
  for (const item of items) {
    if (item?.Name) {
      map[item.Name] = item.Value;
    }
  }
  return {
    amount: map.Amount ?? null,
    receiptNumber: map.MpesaReceiptNumber || '',
    transactionDate: map.TransactionDate ? String(map.TransactionDate) : '',
    phoneNumber: map.PhoneNumber ? String(map.PhoneNumber) : ''
  };
}

// POST /api/mpesa/stk-push
router.post('/stk-push', async (req, res) => {
  try {
    const { orderId, phoneNumber, amount, accountReference } = req.body;

    if (!orderId) {
      return res.status(400).json({ message: 'orderId is required to initiate M-Pesa payment.' });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    const payerPhone = normalizeKenyanPhone(phoneNumber || order.customer?.phone);
    if (!payerPhone) {
      return res.status(400).json({
        message: 'Please enter a valid Kenyan M-Pesa phone number (e.g. 0712 345 678).'
      });
    }

    const payableAmount = Math.max(1, Math.round(Number(amount || order.totalAmount || 0)));
    const reference = accountReference || order.orderNumber || 'KilimoCoffee';

    const stkResponse = await initiateStkPush({
      phoneNumber: payerPhone,
      amount: payableAmount,
      accountReference: reference,
      transactionDesc: `Order ${reference}`
    });

    await Order.findByIdAndUpdate(order._id, {
      $set: {
        paymentMethod: 'M-Pesa',
        paymentStatus: 'Pending',
        mpesa: {
          merchantRequestId: stkResponse.MerchantRequestID,
          checkoutRequestId: stkResponse.CheckoutRequestID,
          phoneNumber: payerPhone,
          amount: payableAmount,
          resultCode: null,
          resultDesc: stkResponse.CustomerMessage || 'STK Push sent to phone',
          receiptNumber: '',
          transactionDate: '',
          paidAt: null
        }
      }
    });

    res.status(200).json({
      mode: stkResponse.mode,
      merchantRequestId: stkResponse.MerchantRequestID,
      checkoutRequestId: stkResponse.CheckoutRequestID,
      customerMessage: stkResponse.CustomerMessage
    });
  } catch (err) {
    console.error('M-Pesa STK Push error:', err.message);
    res.status(400).json({
      message: err.message || 'Could not initiate M-Pesa STK Push.'
    });
  }
});

// POST /api/mpesa/callback (Safaricom Daraja Webhook)
router.post('/callback', async (req, res) => {
  try {
    const callback = req.body?.Body?.stkCallback;
    if (!callback?.CheckoutRequestID) {
      return res.status(200).json({ ResultCode: 0, ResultDesc: 'Accepted' });
    }

    const checkoutRequestId = callback.CheckoutRequestID;
    const resultCode = Number(callback.ResultCode);
    const resultDesc = mapDarajaResultMessage(resultCode, callback.ResultDesc);

    const order = await Order.findOne({ 'mpesa.checkoutRequestId': checkoutRequestId });
    if (!order) {
      return res.status(200).json({ ResultCode: 0, ResultDesc: 'Accepted' });
    }

    if (resultCode === 0) {
      const meta = extractCallbackMetadata(callback.CallbackMetadata?.Item || []);
      const updatedOrder = await Order.findByIdAndUpdate(
        order._id,
        {
          $set: {
            paymentStatus: 'Paid',
            status: order.status === 'Pending' ? 'Confirmed' : order.status,
            'mpesa.resultCode': 0,
            'mpesa.resultDesc': resultDesc,
            'mpesa.receiptNumber': meta.receiptNumber,
            'mpesa.transactionDate': meta.transactionDate,
            'mpesa.phoneNumber': meta.phoneNumber || order.mpesa?.phoneNumber || '',
            'mpesa.amount': meta.amount || order.totalAmount,
            'mpesa.paidAt': new Date()
          }
        },
        { new: true }
      );

      if (updatedOrder) {
        sendOrderStatusEmail(updatedOrder, 'Confirmed');
      }
    } else {
      await Order.findByIdAndUpdate(order._id, {
        $set: {
          paymentStatus: 'Failed',
          'mpesa.resultCode': resultCode,
          'mpesa.resultDesc': resultDesc
        }
      });
    }

    // Daraja requires HTTP 200 acknowledgement
    res.status(200).json({ ResultCode: 0, ResultDesc: 'Callback processed successfully' });
  } catch (err) {
    console.error('M-Pesa callback processing error:', err);
    res.status(200).json({ ResultCode: 0, ResultDesc: 'Accepted' });
  }
});

// GET /api/mpesa/status/:checkoutRequestId (Frontend Polling + STK Query Fallback)
router.get('/status/:checkoutRequestId', async (req, res) => {
  try {
    const { checkoutRequestId } = req.params;
    let order = await Order.findOne({ 'mpesa.checkoutRequestId': checkoutRequestId });

    if (!order) {
      return res.status(404).json({ message: 'Payment session not found.' });
    }

    // If still pending after 12 seconds in sandbox/production, query Daraja directly
    const ageMs = Date.now() - new Date(order.updatedAt || order.createdAt).getTime();
    if (order.paymentStatus === 'Pending' && ageMs > 12000) {
      const queryRes = await queryStkPushStatus(checkoutRequestId);
      if (queryRes && queryRes.ResultCode !== undefined) {
        const code = Number(queryRes.ResultCode);
        if (code === 0) {
          order = await Order.findByIdAndUpdate(
            order._id,
            {
              $set: {
                paymentStatus: 'Paid',
                'mpesa.resultCode': 0,
                'mpesa.resultDesc': 'Payment confirmed via M-Pesa STK Query.',
                'mpesa.paidAt': new Date()
              }
            },
            { new: true }
          );
        } else if (code !== 4999) {
          // 4999 means transaction is still under processing
          order = await Order.findByIdAndUpdate(
            order._id,
            {
              $set: {
                paymentStatus: 'Failed',
                'mpesa.resultCode': code,
                'mpesa.resultDesc': mapDarajaResultMessage(code, queryRes.ResultDesc)
              }
            },
            { new: true }
          );
        }
      }
    }

    res.status(200).json({
      orderId: order._id,
      orderNumber: order.orderNumber,
      paymentStatus: order.paymentStatus || 'Pending',
      receiptNumber: order.mpesa?.receiptNumber || '',
      resultDesc: order.mpesa?.resultDesc || ''
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to check M-Pesa payment status.' });
  }
});

// POST /api/mpesa/simulate-callback (Only active when MPESA_ENV=mock)
router.post('/simulate-callback', async (req, res) => {
  const cfg = getMpesaConfig();
  if (!cfg.isMock) {
    return res.status(403).json({ message: 'Simulation is disabled in live Daraja mode.' });
  }

  const { checkoutRequestId, approve = true } = req.body;
  const order = await Order.findOne({ 'mpesa.checkoutRequestId': checkoutRequestId });
  if (!order) {
    return res.status(404).json({ message: 'Mock payment session not found.' });
  }

  if (approve) {
    const mockReceipt = `SIM${crypto.randomInt(1000000, 9999999)}`;
    const updatedOrder = await Order.findByIdAndUpdate(
      order._id,
      {
        $set: {
          paymentStatus: 'Paid',
          'mpesa.resultCode': 0,
          'mpesa.resultDesc': 'Simulated M-Pesa payment confirmed.',
          'mpesa.receiptNumber': mockReceipt,
          'mpesa.paidAt': new Date()
        }
      },
      { new: true }
    );
    if (updatedOrder) {
      sendOrderStatusEmail(updatedOrder, 'Confirmed');
    }
    return res.status(200).json({ paymentStatus: 'Paid', receiptNumber: mockReceipt });
  }

  await Order.findByIdAndUpdate(order._id, {
    $set: {
      paymentStatus: 'Failed',
      'mpesa.resultCode': 1032,
      'mpesa.resultDesc': 'Simulated cancellation by user.'
    }
  });
  return res.status(200).json({ paymentStatus: 'Failed' });
});

module.exports = router;
