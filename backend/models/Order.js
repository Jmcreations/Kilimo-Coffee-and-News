const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema(
  {
    grade: {
      type: String,
      required: true,
      trim: true
    },
    region: {
      type: String,
      enum: ['Kirinyaga', 'Nyeri', "Murang'a", 'Kiambu', 'Kericho', 'Nandi', 'Machakos'],
      required: true,
      trim: true
    },
    coffeeForm: {
      type: String,
      enum: ['Green Beans', 'Roasted Beans'],
      required: true
    },
    roastLevel: {
      type: String,
      enum: ['Medium Roast', 'Dark Roast', null],
      default: null
    },
    beanFormat: {
      type: String,
      default: 'Whole Beans',
      trim: true
    },
    packSize: {
      type: String,
      enum: ['50g', '100g', '200g', '250g', '300g', '500g', '1kg', '2kg', '3kg', '4kg', '5kg'],
      required: true
    },
    quantity: {
      type: Number,
      required: true,
      min: 1
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0
    }
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
      unique: true
    },
    saleType: {
      type: String,
      default: 'Local Sale'
    },
    items: {
      type: [orderItemSchema],
      required: true,
      validate: [(arr) => arr.length > 0, 'Order must contain at least one item.']
    },
    customer: {
      fullName: { type: String, required: true, trim: true },
      phone: { type: String, required: true, trim: true },
      email: { type: String, default: '', trim: true, lowercase: true },
      county: { type: String, required: true, trim: true },
      deliveryLocation: { type: String, required: true, trim: true },
      notes: { type: String, default: '', trim: true },
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
      mapsUrl: { type: String, default: '' }
    },
    deliveryMethod: {
      type: String,
      enum: ['Doorstep Delivery', 'Pickup Station'],
      default: 'Doorstep Delivery'
    },
    preferredDeliveryDate: {
      type: String,
      default: ''
    },
    subtotal: {
      type: Number,
      required: true,
      min: 0
    },
    deliveryFee: {
      type: Number,
      required: true,
      min: 0
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0
    },
    status: {
      type: String,
      enum: ['Confirmed', 'Prepared', 'On the Way', 'Delivered', 'Cancelled'],
      default: 'Confirmed'
    },
    assignedRider: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    deliveredAt: {
      type: Date,
      default: null
    },
    reviewEmailSent: {
      type: Boolean,
      default: false
    }
  },
  { timestamps: true }
);

orderSchema.pre('save', function (next) {
  if (!this.orderNumber) {
    this.orderNumber = `KLM-${this._id.toString().slice(-6).toUpperCase()}`;
  }
  next();
});

module.exports = mongoose.model('Order', orderSchema);
