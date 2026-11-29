const nodemailer = require('nodemailer');
const crypto = require('crypto');

function createTransporter() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 465),
    secure: String(process.env.SMTP_SECURE || 'true') === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function generateVerificationCode() {
  const code = crypto.randomInt(100000, 999999).toString();
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  return { code, codeHash, expiresAt };
}

async function sendVerificationCodeEmail(toEmail, fullName, code) {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    throw new Error('Email service is not configured (missing SMTP_USER or SMTP_PASS in backend/.env).');
  }

  const transporter = createTransporter();
  const firstName = escapeHtml((fullName || 'Coffee Lover').split(' ')[0]);

  const html = `
  <!DOCTYPE html>
  <html>
  <body style="margin:0;padding:0;background-color:#F5F3EB;font-family:Arial,Helvetica,sans-serif;color:#1F2937;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:28px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:16px;border:1px solid #E5E0D5;overflow:hidden;">
            <tr>
              <td style="background:#1A110A;padding:22px 28px;color:#FFFFFF;">
                <div style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#66BB6A;font-weight:bold;">Kilimo Coffee Kenya</div>
                <div style="font-size:20px;font-weight:bold;margin-top:4px;">Verify Your Email Address</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <p style="margin:0 0 14px;font-size:15px;line-height:1.5;">Hi <strong>${firstName}</strong>,</p>
                <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#4B5563;">
                  Enter this 6-digit verification code on Kilimo Coffee to activate your account and track your coffee orders:
                </p>
                <div style="background:#FDFCF5;border:2px dashed #2E7D32;border-radius:12px;padding:18px;text-align:center;margin-bottom:20px;">
                  <span style="font-family:'Courier New',monospace;font-size:32px;font-weight:bold;letter-spacing:8px;color:#1A110A;">${code}</span>
                </div>
                <p style="margin:0;font-size:12px;color:#6B7280;line-height:1.5;">
                  This code expires in <strong>10 minutes</strong>. If you did not create an account on Kilimo Coffee, you can safely ignore this email.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
  </html>`;

  await transporter.sendMail({
    from: process.env.MAIL_FROM || `"Kilimo Coffee Kenya" <${process.env.SMTP_USER}>`,
    to: toEmail,
    subject: `${code} is your Kilimo Coffee verification code`,
    html
  });
}

async function sendExportInquiryEmails(inquiry) {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    throw new Error('Email service is not configured (missing SMTP_USER or SMTP_PASS).');
  }

  const transporter = createTransporter();
  const fromAddress = process.env.MAIL_FROM || `"Kilimo Coffee Export Desk" <${process.env.SMTP_USER}>`;
  const deskInbox = (process.env.EXPORT_DESK_EMAIL || process.env.SMTP_USER).trim();

  const safeName = escapeHtml(inquiry.fullName);
  const safeCompany = escapeHtml(inquiry.companyName || 'Individual / Direct Buyer');
  const safeCountry = escapeHtml(inquiry.country);
  const safeEmail = escapeHtml(inquiry.email);
  const safePhone = escapeHtml(inquiry.phone || 'Not provided');
  const safeGrade = escapeHtml(inquiry.grade);
  const safeRegion = escapeHtml(inquiry.preferredRegion || 'Any Highland Region');
  const safeVolume = escapeHtml(inquiry.volume);
  const safeDestination = escapeHtml(inquiry.destination);
  const safeIncoterm = escapeHtml(inquiry.incoterm || 'FOB Mombasa');
  const safeNotes = escapeHtml(inquiry.message || 'None provided');

  // 1. Confirmation email to the international buyer
  const buyerHtml = `
  <!DOCTYPE html>
  <html>
  <body style="margin:0;padding:0;background-color:#F5F3EB;font-family:Arial,Helvetica,sans-serif;color:#1E293B;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:28px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#FFFFFF;border-radius:16px;border:1px solid #E5E0D5;overflow:hidden;">
            <tr>
              <td style="background:#1A110A;padding:24px 28px;color:#FFFFFF;">
                <div style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#66BB6A;font-weight:bold;">
                  Kilimo Coffee Kenya &bull; International Export Desk
                </div>
                <div style="font-size:22px;font-weight:bold;margin-top:6px;">Export Inquiry Received</div>
                <div style="font-size:13px;color:#D1D5DB;margin-top:4px;">
                  Reference: <strong style="color:#66BB6A;">${inquiry.referenceCode}</strong>
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <p style="margin:0 0 14px;font-size:15px;line-height:1.5;">
                  Dear <strong>${safeName}</strong>,
                </p>
                <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#4B5563;">
                  Thank you for contacting Kilimo Coffee Kenya. Our export specialists have logged your green coffee inquiry and will respond within <strong>24 hours</strong> with current NCE auction availability, FOB/CIF pricing, and sample dispatch options.
                </p>

                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FDFCF5;border:1px solid #E5E0D5;border-radius:12px;padding:16px;font-size:13px;">
                  <tr>
                    <td style="padding:6px 0;color:#6B7280;width:42%;">Coffee Type</td>
                    <td style="padding:6px 0;font-weight:bold;color:#1A110A;">Green Beans (Unroasted Export Lot)</td>
                  </tr>
                  <tr>
                    <td style="padding:6px 0;color:#6B7280;">Requested Grade</td>
                    <td style="padding:6px 0;font-weight:bold;color:#2E7D32;">Grade ${safeGrade}</td>
                  </tr>
                  <tr>
                    <td style="padding:6px 0;color:#6B7280;">Preferred Origin</td>
                    <td style="padding:6px 0;font-weight:bold;color:#1A110A;">${safeRegion}</td>
                  </tr>
                  <tr>
                    <td style="padding:6px 0;color:#6B7280;">Estimated Volume</td>
                    <td style="padding:6px 0;font-weight:bold;color:#1A110A;">${safeVolume} MT</td>
                  </tr>
                  <tr>
                    <td style="padding:6px 0;color:#6B7280;">Destination &amp; Terms</td>
                    <td style="padding:6px 0;font-weight:bold;color:#1A110A;">${safeDestination} (${safeIncoterm})</td>
                  </tr>
                </table>

                <p style="margin:20px 0 0;font-size:12px;line-height:1.6;color:#6B7280;">
                  All export shipments include full Phytosanitary Certification, ICO Certificate of Origin, Weight &amp; Quality Notes, and pre-shipment cupping reports. Simply reply to this email if you need to attach additional specifications.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
  </html>`;

  // 2. Internal alert email to your export desk (Reply-To set to buyer's email)
  const adminHtml = `
  <!DOCTYPE html>
  <html>
  <body style="margin:0;padding:0;background-color:#F5F3EB;font-family:Arial,Helvetica,sans-serif;color:#1E293B;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#FFFFFF;border-radius:14px;border:1px solid #E5E0D5;padding:24px;">
            <tr>
              <td>
                <div style="font-size:11px;font-weight:bold;text-transform:uppercase;color:#2E7D32;">New Export Lead</div>
                <div style="font-size:20px;font-weight:bold;color:#1A110A;margin-top:4px;">
                  ${inquiry.referenceCode} &mdash; Grade ${safeGrade} (${safeVolume} MT)
                </div>
                <p style="font-size:13px;color:#4B5563;margin:8px 0 18px;">
                  Hit <strong>Reply</strong> on this email to respond directly to <strong>${safeName}</strong> (${safeEmail}).
                </p>

                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;border-top:1px solid #E5E7EB;">
                  <tr><td style="padding:8px 0;color:#6B7280;width:36%;">Buyer Name</td><td style="padding:8px 0;font-weight:bold;">${safeName}</td></tr>
                  <tr><td style="padding:8px 0;color:#6B7280;">Company</td><td style="padding:8px 0;">${safeCompany}</td></tr>
                  <tr><td style="padding:8px 0;color:#6B7280;">Country</td><td style="padding:8px 0;">${safeCountry}</td></tr>
                  <tr><td style="padding:8px 0;color:#6B7280;">Email</td><td style="padding:8px 0;"><a href="mailto:${safeEmail}">${safeEmail}</a></td></tr>
                  <tr><td style="padding:8px 0;color:#6B7280;">Phone / WhatsApp</td><td style="padding:8px 0;">${safePhone}</td></tr>
                  <tr><td style="padding:8px 0;color:#6B7280;">Coffee Spec</td><td style="padding:8px 0;font-weight:bold;color:#2E7D32;">Green Beans &bull; Grade ${safeGrade} &bull; ${safeRegion}</td></tr>
                  <tr><td style="padding:8px 0;color:#6B7280;">Volume</td><td style="padding:8px 0;font-weight:bold;">${safeVolume} MT</td></tr>
                  <tr><td style="padding:8px 0;color:#6B7280;">Destination</td><td style="padding:8px 0;">${safeDestination} (${safeIncoterm})</td></tr>
                  <tr><td style="padding:8px 0;color:#6B7280;">Additional Notes</td><td style="padding:8px 0;">${safeNotes}</td></tr>
                </table>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
  </html>`;

  await Promise.all([
    transporter.sendMail({
      from: fromAddress,
      to: inquiry.email,
      replyTo: deskInbox,
      subject: `Kilimo Coffee Export Inquiry (${inquiry.referenceCode}) — Grade ${inquiry.grade}`,
      html: buyerHtml
    }),
    transporter.sendMail({
      from: fromAddress,
      to: deskInbox,
      replyTo: inquiry.email,
      subject: `[Export Lead ${inquiry.referenceCode}] ${inquiry.companyName || inquiry.fullName} — ${inquiry.volume} MT Grade ${inquiry.grade}`,
      html: adminHtml
    })
  ]);
}

function getStageConfig(status, order) {
  const county = order.customer?.county || 'Nairobi';
  const location = order.customer?.deliveryLocation || 'your drop-off location';
  const riderName = order.assignedRider?.name || 'our dispatch partner';

  switch (status) {
    case 'Prepared':
      return {
        percent: 42,
        subject: `Order ${order.orderNumber} is roasted, packed & ready for dispatch`,
        headline: 'Your coffee lot is packed and sealed',
        events: [
          { label: `Coffee lot freshly prepared, sealed & labeled for ${county}`, active: true },
          { label: 'Order confirmed & scheduled at Kilimo Roastery', active: false }
        ]
      };
    case 'On the Way':
      return {
        percent: 76,
        subject: `Order ${order.orderNumber} is on the way to ${location}`,
        headline: `Rider (${riderName}) is heading to ${location}`,
        events: [
          { label: `Package is delivering to customer, ${location}`, active: true },
          { label: 'Package handed over to dispatch rider', active: false },
          { label: 'Coffee lot freshly prepared & sealed', active: false },
          { label: 'Order details confirmed by Kilimo Coffee', active: false }
        ]
      };
    case 'Delivered':
      return {
        percent: 100,
        subject: `Order ${order.orderNumber} has been delivered`,
        headline: 'Delivered — enjoy your Kenyan highland coffee!',
        events: [
          { label: `Delivered to ${order.customer?.fullName || 'customer'} at ${location}`, active: true },
          { label: `Rider (${riderName}) arrived at destination`, active: false },
          { label: 'Coffee lot freshly prepared & sealed', active: false },
          { label: 'Order details confirmed by Kilimo Coffee', active: false }
        ]
      };
    case 'Confirmed':
    default:
      return {
        percent: 14,
        subject: `Order ${order.orderNumber} confirmed — Kilimo Coffee`,
        headline: 'We have received your coffee order',
        events: [
          { label: 'Order details confirmed & queued for preparation', active: true }
        ]
      };
  }
}

function formatEATDate(dateInput) {
  const d = dateInput ? new Date(dateInput) : new Date();
  return d.toLocaleString('en-KE', {
    timeZone: 'Africa/Nairobi',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
}

async function sendOrderStatusEmail(order, status) {
  try {
    const recipient = order?.customer?.email;
    if (!recipient || !process.env.SMTP_USER || !process.env.SMTP_PASS || status === 'Cancelled') {
      return;
    }

    const transporter = createTransporter();
    const frontendUrl = (process.env.FRONTEND_URL || 'https://kilimonews.co.ke').replace(/\/+$/, '');
    const riderIconUrl = `${frontendUrl}/Images/delivery-rider.png`;
    const stage = getStageConfig(status, order);
    const pct = stage.percent;
    const remainingPct = Math.max(0, 100 - pct);
    const riderLeftSpacer = Math.max(0, Math.min(88, pct - 6));
    const timestamp = formatEATDate(new Date());

    const itemsRows = (order.items || [])
      .map((item) => {
        const prep =
          item.coffeeForm === 'Green Beans'
            ? 'Green Beans (Unroasted)'
            : item.roastLevel || 'Medium Roast';
        return `
          <tr>
            <td style="padding:8px 0;border-bottom:1px solid #F3F4F6;font-size:13px;color:#1F2937;">
              <strong>${item.quantity}&times; ${item.region} Grade ${item.grade || 'AA'}</strong>
              <span style="color:#6B7280;"> (${item.packSize} &bull; ${prep} &bull; ${item.beanFormat || 'Whole Beans'})</span>
            </td>
            <td align="right" style="padding:8px 0;border-bottom:1px solid #F3F4F6;font-size:13px;font-weight:bold;color:#4B3621;white-space:nowrap;">
              KES ${(item.unitPrice * item.quantity).toLocaleString()}
            </td>
          </tr>`;
      })
      .join('');

    const timelineRows = stage.events
      .map(
        (ev, idx) => `
        <tr>
          <td width="135" valign="top" style="padding:6px 10px 6px 0;font-size:12px;font-weight:${ev.active ? 'bold' : 'normal'};color:${ev.active ? '#1E293B' : '#94A3B8'};white-space:nowrap;">
            ${idx === 0 ? timestamp : 'Completed'}
          </td>
          <td valign="top" style="padding:6px 0;font-size:13px;font-weight:${ev.active ? 'bold' : 'normal'};color:${ev.active ? '#1E293B' : '#64748B'};">
            ${ev.label}
          </td>
        </tr>`
      )
      .join('');

    const html = `
    <!DOCTYPE html>
    <html>
    <body style="margin:0;padding:0;background-color:#F5F3EB;font-family:Arial,Helvetica,sans-serif;color:#1E293B;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:28px 12px;">
        <tr>
          <td align="center">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border-radius:16px;border:1px solid #E5E0D5;padding:32px 28px;">
              <tr>
                <td>
                  <div style="font-size:26px;font-weight:bold;color:#1E293B;line-height:1.2;">Delivery status</div>
                  <div style="font-size:15px;font-weight:bold;color:#1E293B;margin-top:4px;">
                    Order <span style="color:#E67E22;">#${order.orderNumber}</span>
                  </div>
                  <p style="margin:12px 0 0;font-size:14px;color:#475569;line-height:1.5;">
                    Hi ${escapeHtml(order.customer.fullName)}, ${stage.headline}.
                  </p>
                </td>
              </tr>

              <tr>
                <td style="padding-top:26px;padding-bottom:6px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                    <tr>
                      <td width="${riderLeftSpacer}%"></td>
                      <td align="left">
                        <img src="${riderIconUrl}" width="36" height="36" alt="Rider" style="display:block;border:0;" />
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>

              <tr>
                <td>
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-radius:999px;overflow:hidden;background-color:#E5E7EB;">
                    <tr>
                      <td width="${pct}%" height="10" bgcolor="#F59E0B" style="background-color:#F59E0B;height:10px;font-size:1px;line-height:1px;">&nbsp;</td>
                      ${remainingPct > 0 ? `<td width="${remainingPct}%" height="10" bgcolor="#E5E7EB" style="background-color:#E5E7EB;height:10px;font-size:1px;line-height:1px;">&nbsp;</td>` : ''}
                    </tr>
                  </table>
                </td>
              </tr>

              <tr>
                <td style="padding-top:14px;padding-bottom:26px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                    <tr>
                      <td width="33%" align="left" style="font-size:13px;font-weight:${status === 'Confirmed' ? 'bold' : 'normal'};color:${status === 'Confirmed' ? '#1E293B' : '#64748B'};">
                        &#128230; Confirmed
                      </td>
                      <td width="34%" align="center" style="font-size:13px;font-weight:${status === 'Prepared' || status === 'On the Way' ? 'bold' : 'normal'};color:${status === 'Prepared' || status === 'On the Way' ? '#1E293B' : '#64748B'};">
                        &#128666; ${status === 'Prepared' ? 'Prepared' : 'On the Way'}
                      </td>
                      <td width="33%" align="right" style="font-size:13px;font-weight:${status === 'Delivered' ? 'bold' : 'normal'};color:${status === 'Delivered' ? '#2E7D32' : '#64748B'};">
                        &#9989; Delivered
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>

              <tr>
                <td style="padding:16px;background:#F8FAFC;border-radius:12px;border:1px solid #E2E8F0;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                    ${timelineRows}
                  </table>
                </td>
              </tr>

              <tr>
                <td style="padding-top:22px;">
                  <div style="font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:0.8px;color:#4B3621;margin-bottom:8px;">
                    Coffee Order Summary
                  </div>
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                    ${itemsRows}
                    <tr>
                      <td style="padding-top:10px;font-size:13px;color:#6B7280;">Delivery (${escapeHtml(order.deliveryMethod)})</td>
                      <td align="right" style="padding-top:10px;font-size:13px;color:#4B3621;">KES ${Number(order.deliveryFee || 0).toLocaleString()}</td>
                    </tr>
                    <tr>
                      <td style="padding-top:6px;font-size:15px;font-weight:bold;color:#1E293B;">Total Paid</td>
                      <td align="right" style="padding-top:6px;font-size:15px;font-weight:bold;color:#2E7D32;">KES ${Number(order.totalAmount || 0).toLocaleString()}</td>
                    </tr>
                  </table>
                </td>
              </tr>

              <tr>
                <td align="center" style="padding-top:24px;">
                  <a href="${frontendUrl}/account" style="display:inline-block;background:#2E7D32;color:#FFFFFF;text-decoration:none;font-size:13px;font-weight:bold;padding:12px 24px;border-radius:10px;">
                    Track Live Order in Your Account &rarr;
                  </a>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>`;

    await transporter.sendMail({
      from: process.env.MAIL_FROM || `"Kilimo Coffee Kenya" <${process.env.SMTP_USER}>`,
      to: recipient,
      subject: stage.subject,
      html
    });
  } catch (err) {
    console.error('Delivery status email failed:', err.message);
  }
}

module.exports = {
  generateVerificationCode,
  sendVerificationCodeEmail,
  sendExportInquiryEmails,
  sendOrderStatusEmail
};
