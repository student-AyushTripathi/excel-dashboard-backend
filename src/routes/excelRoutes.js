import express from "express";
import multer from "multer";
import { uploadExcel, getUniquePhones, getLedgerData } from "../controllers/excelController.js"; 

const router = express.Router();
const upload = multer({ dest: "uploads/" }); 

router.post("/upload", upload.single("excel"), (req, res) => {
  console.log("📡 Upload request received", req.file); 
  uploadExcel(req, res); 
});

router.get("/phones", (req, res) => { 
  console.log("📡 Phones request received");
  getUniquePhones(req, res);
});

router.get("/ledger", (req, res) => {
  console.log("📡 Ledger request received with params", req.query); 
  getLedgerData(req, res);
});

export default router; 






