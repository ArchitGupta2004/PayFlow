
const express = require("express");
const router = express.Router();

const {
    createPayment,
    getPayments,
    getPaymentById,
    createRazorpayOrder,
    verifyRazorpayPayment
} = require("../controllers/paymentController");

router.post("/", createPayment);
router.post("/create-order", createRazorpayOrder);
router.post("/verify", verifyRazorpayPayment);

router.get("/", getPayments);
router.get("/:id", getPaymentById);

module.exports = router;
