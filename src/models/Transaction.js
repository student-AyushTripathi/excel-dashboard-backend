
import mongoose from "mongoose";

const TransactionSchema = new mongoose.Schema({
  TransactionDate: { type: Date, required: true }, // store full datetime
  EmployeeId: { type: Number },
  MakerName: { type: String },
  MobileNumber: { type: String, required: true, index: true },
  TotalTransactionAmount: { type: Number },
  ApprovedAmount: { type: Number },
  RunningBalance: { type: Number },
  TransactionID: { type: String, unique: true, required: true },  
  TrxnRefId: { type: String },
  TransactionCategory: { type: String },
  ApprovalStatus: { type: String },
  ApprovalLevel: { type: String },
  RejectedReason: { type: String },
  TrxnNotes: { type: String },
  TagCode: { type: String },
  SpendingCategory: { type: String },
  StoreCode: { type: String }, // renamed from "Store Code" for schema convention
  StoreName: { type: String },
  Remarks: { type: String },
  Status: { type: String },
  TransactionType: { type: String }, // 'DEBIT' or 'CREDIT'
  TransactionMerchant: { type: String },
  PayeeUPI: { type: String },
  RecipientName: { type: String }, // raw recipient name
  RecipientNameRaw: { type: String }, // original value from sheet (if separate)
  RecipientNameNormalized: { type: String, enum: ['bajajfinserv', 'others'] }, 
  EmployeeDepartment: { type: String },
  BankRRN: { type: String },
  Amount: { type: Number }, // final transacted amount
  ReceiptUrl1: { type: String },
  ReceiptUrl2: { type: String },
  ReceiptUrl3: { type: String },
  DisplayPan: { type: String }
}, { timestamps: true });

TransactionSchema.index({ MobileNumber: 1, TransactionDate: -1 }); // for fast ledger queries

export default mongoose.model('Transaction', TransactionSchema);