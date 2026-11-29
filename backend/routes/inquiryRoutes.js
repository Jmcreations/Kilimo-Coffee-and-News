const express = require('express');
const Inquiry = require('../models/inquiry');
const { verifyToken } = require('../middleware/auth');
const { sendExportInquiryEmails } = require('../services/email');

const router = express.Router();

const ALLOWED_GRADES = ['AA', 'AB', 'PB', 'E', 'C', 'TT'];

function requireAdmin(req, res, next) {
  const role = (req.user?.role || '').toLowerCase().trim();
  if (role !== 'admin' && role !== 'super_admin') {
    return res.status(403).json({ message: 'Admin privileges required.' });
  }
  next();
}

// POST /api/inquiries (Public International Export Inquiry submission)
router.post('/', async (req, res) => {
  try {
    const {
      fullName,
      companyName = '',
      country,
      email,
      phone = '',
      grade,
      preferredRegion = 'Any Highland Region',
      volume,
      destination,
      incoterm = 'FOB Mombasa',
      message = ''
    } = req.body;

    if (!fullName || !country || !email || !grade || !volume || !destination) {
      return res.status(400).json({
        message: 'Please complete all required fields (Name, Country, Email, Grade, Volume, and Destination).'
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({ message: 'Please enter a valid email address.' });
    }

    const normalizedGrade = String(grade).trim().toUpperCase();
    if (!ALLOWED_GRADES.includes(normalizedGrade)) {
      return res.status(400).json({ message: 'Please select a valid Kenyan coffee grade.' });
    }

    const inquiry = await Inquiry.create({
      fullName: String(fullName).trim(),
      companyName: String(companyName).trim(),
      country: String(country).trim(),
      email: normalizedEmail,
      phone: String(phone).trim(),
      beanType: 'Green Beans',
      grade: normalizedGrade,
      preferredRegion: String(preferredRegion || 'Any Highland Region').trim(),
      volume: String(volume).trim(),
      destination: String(destination).trim(),
      incoterm: String(incoterm || 'FOB Mombasa').trim(),
      message: String(message).trim()
    });

    let emailSent = true;
    try {
      await sendExportInquiryEmails(inquiry);
    } catch (mailErr) {
      emailSent = false;
      console.error('Export inquiry email notification failed:', mailErr.message);
    }

    res.status(201).json({
      message: 'Export inquiry received.',
      referenceCode: inquiry.referenceCode,
      emailSent,
      inquiry
    });
  } catch (err) {
    res.status(500).json({ message: 'Could not submit inquiry.', error: err.message });
  }
});

// GET /api/inquiries (Admin / Super Admin list of export inquiries)
router.get('/', verifyToken, requireAdmin, async (_req, res) => {
  try {
    const inquiries = await Inquiry.find().sort({ createdAt: -1 });
    res.status(200).json(inquiries);
  } catch (err) {
    res.status(500).json({ message: 'Failed to load inquiries.', error: err.message });
  }
});

// PATCH /api/inquiries/:id/status (Admin / Super Admin status tracking)
router.patch('/:id/status', verifyToken, requireAdmin, async (req, res) => {
  try {
    const { status } = req.body;
    const allowed = ['New', 'Quoted', 'Sample Sent', 'Contracted', 'Closed'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ message: 'Invalid inquiry status.' });
    }

    const updated = await Inquiry.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true }
    );
    if (!updated) {
      return res.status(404).json({ message: 'Inquiry not found.' });
    }

    res.status(200).json(updated);
  } catch (err) {
    res.status(500).json({ message: 'Failed to update inquiry status.', error: err.message });
  }
});

module.exports = router;
