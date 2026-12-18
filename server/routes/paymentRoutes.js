const express = require("express");
const router = express.Router();
const {
    createPayment,
    getPayments,
    getPaymentById,
    createRazorpayOrder
} = require("../controllers/paymentController");
router.post("/", createPayment);
router.get("/", getPayments);
router.get("/:id", getPaymentById);
router.post("/create-order", createRazorpayOrder);
module.exports = router;
