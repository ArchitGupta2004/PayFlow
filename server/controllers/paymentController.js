
const crypto = require("crypto");
const Payment = require("../models/payment");
const Customer = require("../models/customer");
const getRazorpayInstance = require("../config/razorpay");

// Create Payment
const createPayment = async (req, res, next) => {
    try {
        const {
            customer,
            amount,
            currency,
            paymentMethod,
            description
        } = req.body;

        if (!customer || !amount || !paymentMethod) {
            return res.status(400).json({
                success: false,
                message: "Customer, amount and payment method are required"
            });
        }

        const existingCustomer = await Customer.findById(customer);

        if (!existingCustomer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found"
            });
        }

        const payment = await Payment.create({
            customer,
            amount,
            currency,
            paymentMethod,
            description
        });

        return res.status(201).json({
            success: true,
            message: "Payment created successfully",
            data: payment
        });
    } catch (error) {
        next(error);
    }
};

// Get All Payments
const getPayments = async (req, res, next) => {
    try {
        const payments = await Payment.find()
            .populate("customer", "name email")
            .sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            count: payments.length,
            data: payments
        });
    } catch (error) {
        next(error);
    }
};

// Get Payment By ID
const getPaymentById = async (req, res, next) => {
    try {
        const payment = await Payment.findById(req.params.id)
            .populate("customer", "name email");

        if (!payment) {
            return res.status(404).json({
                success: false,
                message: "Payment not found"
            });
        }

        return res.status(200).json({
            success: true,
            data: payment
        });
    } catch (error) {
        next(error);
    }
};

// Create Razorpay Order
const createRazorpayOrder = async (req, res, next) => {
    try {
        const {
            customer,
            amount,
            currency = "INR",
            description
        } = req.body;

        if (!customer || amount === undefined || amount === null) {
            return res.status(400).json({
                success: false,
                message: "Customer and amount are required"
            });
        }

        if (!Number.isSafeInteger(amount) || amount < 100) {
            return res.status(400).json({
                success: false,
                message: "Amount must be an integer of at least 100 paise"
            });
        }

        if (currency !== "INR") {
            return res.status(400).json({
                success: false,
                message: "Only INR currency is currently supported"
            });
        }

        const existingCustomer = await Customer.findById(customer);

        if (!existingCustomer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found"
            });
        }

        const razorpayInstance = getRazorpayInstance();

        const razorpayOrder = await razorpayInstance.orders.create({
            amount,
            currency,
            receipt: `payflow_${Date.now()}`,
            notes: {
                customerId: customer.toString(),
                description: description || "PayFlow payment"
            }
        });

        const payment = await Payment.create({
            customer,
            amount,
            currency,
            description,
            status: "pending",
            providerOrderId: razorpayOrder.id
        });

        return res.status(201).json({
            success: true,
            message: "Razorpay order created successfully",
            data: {
                paymentId: payment._id,
                orderId: razorpayOrder.id,
                amount: razorpayOrder.amount,
                currency: razorpayOrder.currency,
                keyId: process.env.RAZORPAY_KEY_ID
            }
        });
    } catch (error) {
        next(error);
    }
};

// Verify Razorpay Payment Signature
const verifyRazorpayPayment = async (req, res, next) => {
    try {
        const {
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature
        } = req.body;

        if (
            !razorpay_order_id ||
            !razorpay_payment_id ||
            !razorpay_signature
        ) {
            return res.status(400).json({
                success: false,
                message: "Order ID, payment ID and signature are required"
            });
        }

        if (!/^[a-fA-F0-9]{64}$/.test(razorpay_signature)) {
            return res.status(400).json({
                success: false,
                message: "Invalid payment signature format"
            });
        }

        const keySecret = process.env.RAZORPAY_KEY_SECRET;

        if (!keySecret) {
            const error = new Error(
                "Razorpay credentials are not configured"
            );
            error.statusCode = 500;
            throw error;
        }

        const payment = await Payment.findOne({
            providerOrderId: razorpay_order_id
        });

        if (!payment) {
            return res.status(404).json({
                success: false,
                message: "Payment order not found"
            });
        }

        const expectedSignature = crypto
            .createHmac("sha256", keySecret)
            .update(`${razorpay_order_id}|${razorpay_payment_id}`)
            .digest();

        const receivedSignature = Buffer.from(
            razorpay_signature,
            "hex"
        );

        const isSignatureValid =
            expectedSignature.length === receivedSignature.length &&
            crypto.timingSafeEqual(
                expectedSignature,
                receivedSignature
            );

        if (!isSignatureValid) {
            return res.status(400).json({
                success: false,
                message: "Payment signature verification failed"
            });
        }

        if (payment.status === "succeeded") {
            if (payment.providerPaymentId === razorpay_payment_id) {
                return res.status(200).json({
                    success: true,
                    message: "Payment signature already verified",
                    data: {
                        paymentId: payment._id,
                        orderId: payment.providerOrderId,
                        paymentIdFromProvider: payment.providerPaymentId,
                        status: payment.status
                    }
                });
            }

            return res.status(409).json({
                success: false,
                message: "Payment has already been completed"
            });
        }

        if (payment.status === "failed") {
            return res.status(409).json({
                success: false,
                message: "Failed payment cannot be verified"
            });
        }

        payment.providerPaymentId = razorpay_payment_id;
        payment.status = "processing";

        await payment.save();

        return res.status(200).json({
            success: true,
            message: "Payment signature verified. Awaiting capture confirmation.",
            data: {
                paymentId: payment._id,
                orderId: payment.providerOrderId,
                paymentIdFromProvider: payment.providerPaymentId,
                status: payment.status
            }
        });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    createPayment,
    getPayments,
    getPaymentById,
    createRazorpayOrder,
    verifyRazorpayPayment
};
