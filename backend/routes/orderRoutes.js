const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Order = require('../models/Order');
const { verifyToken, authorizeRoles } = require('../middleware/auth');
const { sendOrderStatusEmail } = require('../services/email');

const ALLOWED_PACK_SIZES = [
  '50g',
  '100g',
  '200g',
  '250g',
  '300g',
  '500g',
  '1kg',
  '2kg',
  '3kg',
  '4kg',
  '5kg'
];

const ALLOWED_REGIONS = [
  'Kirinyaga',
  'Nyeri',
  "Murang'a",
  'Kiambu',
  'Kericho',
  'Nandi',
  'Machakos'
];

function normalizeRegion(rawRegion) {
  const cleaned = (rawRegion || '').trim();
  if (/^murang'?a$/i.test(cleaned)) return "Murang'a";
  const match = ALLOWED_REGIONS.find((r) => r.toLowerCase() === cleaned.toLowerCase());
  return match || 'Kirinyaga';
}

// POST /api/orders - Public & authenticated customer local coffee checkout
router.post('/', async (req, res) => {
  try {
    const { items, customer, deliveryMethod, preferredDeliveryDate } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Your cart is empty.' });
    }

    if (!customer?.fullName || !customer?.phone || !customer?.county || !customer?.deliveryLocation) {
      return res.status(400).json({
        message: 'Customer full name, phone, county, and delivery location are required.'
      });
    }

    const resolvedDeliveryMethod =
      deliveryMethod || customer.deliveryMethod || 'Doorstep Delivery';

    const normalizedItems = items.map((item) => {
      const rawForm = (item.coffeeForm || item.roastOption || '').trim();
      const isGreen =
        rawForm === 'Green Beans' || item.roastLevel === 'Green Beans';

      const resolvedCoffeeForm = isGreen ? 'Green Beans' : 'Roasted Beans';

      let resolvedRoast = null;
      if (!isGreen) {
        const rawRoast = (item.roastLevel || rawForm || '').toLowerCase();
        resolvedRoast = rawRoast.includes('dark') ? 'Dark Roast' : 'Medium Roast';
      }

      const resolvedPackSize = ALLOWED_PACK_SIZES.includes(item.packSize || item.size)
        ? item.packSize || item.size
        : '500g';

      return {
        grade: (item.grade || 'AA').trim().toUpperCase(),
        region: normalizeRegion(item.region),
        coffeeForm: resolvedCoffeeForm,
        roastLevel: resolvedRoast,
        beanFormat: 'Whole Beans',
        packSize: resolvedPackSize,
        quantity: Math.max(1, Number(item.quantity) || 1),
        unitPrice: Math.max(0, Number(item.unitPrice ?? item.price) || 0)
      };
    });

    const subtotal = normalizedItems.reduce(
      (sum, item) => sum + item.unitPrice * item.quantity,
      0
    );

    const fee = resolvedDeliveryMethod === 'Pickup Station' ? 150 : 350;

    const lat = typeof customer.latitude === 'number' ? customer.latitude : null;
    const lng = typeof customer.longitude === 'number' ? customer.longitude : null;
    const mapsUrl =
      customer.mapsUrl ||
      (lat !== null && lng !== null ? `https://www.google.com/maps?q=${lat},${lng}` : '');

    const normalizedCustomer = {
      fullName: customer.fullName.trim(),
      phone: customer.phone.trim(),
      email: (customer.email || '').trim().toLowerCase(),
      county: customer.county.trim(),
      deliveryLocation: customer.deliveryLocation.trim(),
      notes: (customer.notes || '').trim(),
      latitude: lat,
      longitude: lng,
      mapsUrl
    };

    const newOrder = new Order({
      saleType: 'Local Sale',
      items: normalizedItems,
      customer: normalizedCustomer,
      deliveryMethod: resolvedDeliveryMethod,
      preferredDeliveryDate: preferredDeliveryDate || '',
      subtotal,
      deliveryFee: fee,
      totalAmount: subtotal + fee
    });

    const savedOrder = await newOrder.save();
    const orderNumber =
      savedOrder.orderNumber || `KLM-${savedOrder._id.toString().slice(-6).toUpperCase()}`;

    sendOrderStatusEmail(savedOrder, 'Confirmed');

    res.status(201).json({
      ...savedOrder.toObject(),
      orderNumber,
      order: savedOrder
    });
  } catch (err) {
    console.error('Order creation error:', err);
    res.status(400).json({ message: err.message || 'Failed to place coffee order.' });
  }
});

// GET /api/orders/my-orders - Logged-in client's ongoing & past orders
router.get('/my-orders', verifyToken, async (req, res) => {
  try {
    const email = (req.user.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(200).json([]);
    }

    const escapedEmail = email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const orders = await Order.find({
      'customer.email': { $regex: new RegExp(`^${escapedEmail}$`, 'i') }
    })
      .populate('assignedRider', 'name phone')
      .sort({ createdAt: -1 });

    res.status(200).json(orders);
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch your orders.', error: err.message });
  }
});

// GET /api/orders - View all orders (Delivery riders & Admins)
router.get('/', verifyToken, authorizeRoles('delivery', 'admin'), async (req, res) => {
  try {
    const filter = {};
    if (req.query.status && req.query.status !== 'All') {
      filter.status = req.query.status;
    }

    const orders = await Order.find(filter)
      .populate('assignedRider', 'name phone email')
      .sort({ createdAt: -1 });

    res.status(200).json(orders);
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch orders.', error: err.message });
  }
});

// PATCH /api/orders/:id/status - Update delivery progress & trigger customer email
router.patch('/:id/status', verifyToken, authorizeRoles('delivery', 'admin'), async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid order ID.' });
    }

    const order = await Order.findById(id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    const previousStatus = order.status;
    order.status = status;

    if (req.user.role === 'delivery' && !order.assignedRider) {
      order.assignedRider = req.user.id;
    }

    if (status === 'Delivered' && previousStatus !== 'Delivered') {
      order.deliveredAt = new Date();
      order.reviewEmailSent = false;
    }

    await order.save();
    const populated = await order.populate('assignedRider', 'name phone email');

    if (status && status !== previousStatus) {
      sendOrderStatusEmail(populated, status);
    }

    res.status(200).json(populated);
  } catch (err) {
    res.status(400).json({ message: err.message || 'Failed to update order status.' });
  }
});

// DELETE /api/orders/:id - Remove order (Admin only)
router.delete('/:id', verifyToken, authorizeRoles('admin'), async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid order ID.' });
    }

    const deleted = await Order.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    res.status(200).json({ message: 'Order deleted.' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete order.' });
  }
});

module.exports = router;
