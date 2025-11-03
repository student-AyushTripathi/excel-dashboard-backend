

import XLSX from "xlsx";
import fs from "fs";
import Transaction from "../models/Transaction.js";

// Upload Excel
export const uploadExcel = async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: "No file uploaded" });
  }

  const filePath = req.file.path;

  try {
    console.log("📖 Backend: Reading Excel file...");
    const workbook = XLSX.readFile(filePath);
    const sheetName = workbook.SheetNames[0];
    const data = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1 });

    // Step 1: Extract all TransactionIDs from Excel
    const excelTransactionIDs = [];
    for (let i = 1; i < data.length; i++) {
      const transactionID = (data[i][7] || "").trim().toUpperCase();
      if (transactionID) {
        excelTransactionIDs.push(transactionID);
      }
    }

    console.log(`📋 Found ${excelTransactionIDs.length} transactions in Excel`);

    // Step 2: Fetch all existing TransactionIDs from database in one query
    const existingTransactions = await Transaction.find(
      { TransactionID: { $in: excelTransactionIDs } },
      { TransactionID: 1 }
    ).lean();

    const existingIDs = new Set(existingTransactions.map(t => t.TransactionID));
    console.log(`💾 Found ${existingIDs.size} existing transactions in database`);

    const operations = [];
    const duplicateTransactions = [];

    // Step 3: Process each row
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      const transactionID = (row[7] || "").trim().toUpperCase();

      if (!transactionID) continue;

      const dateOnly = row[0] ? new Date(row[0]) : null;
      const recipientRaw = row[23] || "";
      const recipientNorm =
        recipientRaw.toLowerCase().includes("bajaj") ||
        recipientRaw.toLowerCase().includes("bajajfinserv") ||
        recipientRaw.toLowerCase().includes("bajaj finance") ||
        recipientRaw.toLowerCase().includes("bajaj finance entertainment") ||
        recipientRaw.toLowerCase().includes("bajaj finance entert")
          ? "bajajfinserv"
          : "others";

      const transactionData = {
        TransactionDate: dateOnly,
        EmployeeId: parseInt(row[1]) || 0,
        MakerName: row[2] || "",
        MobileNumber: row[3],
        TotalTransactionAmount: parseFloat(row[4]) || 0,
        ApprovedAmount: parseFloat(row[5]) || 0,
        RunningBalance: parseFloat(row[6]) || 0,
        TransactionID: transactionID,
        TrxnRefId: row[8],
        TransactionCategory: row[9],
        ApprovalStatus: row[10],
        ApprovalLevel: row[11],
        RejectedReason: row[12],
        TrxnNotes: row[13],
        TagCode: row[14],
        SpendingCategory: row[15],
        StoreCode: row[16],
        StoreName: row[17],
        Remarks: row[18],
        Status: row[19],
        TransactionType: row[20],
        TransactionMerchant: row[21],
        PayeeUPI: row[22],
        RecipientName: recipientRaw,
        RecipientNameRaw: recipientRaw,
        RecipientNameNormalized: recipientNorm,
        EmployeeDepartment: row[24],
        BankRRN: row[25],
        Amount: parseFloat(row[26]) || 0,
        ReceiptUrl1: row[27],
        ReceiptUrl2: row[28],
        ReceiptUrl3: row[29],
        DisplayPan: row[30],
      };

      // Check if duplicate
      if (existingIDs.has(transactionID)) {
        duplicateTransactions.push(transactionData);
      } else {
        operations.push({
          insertOne: {
            document: transactionData
          }
        });
      }
    }

    // Log duplicate transactions
    if (duplicateTransactions.length > 0) {
      console.log("\n⚠️ ========================================");
      console.log(`⚠️ DUPLICATE TRANSACTIONS FOUND: ${duplicateTransactions.length}`);
      console.log("⚠️ These transactions are being ignored as their TransactionID already exists:");
      console.log("⚠️ ========================================\n");
      
      duplicateTransactions.forEach((txn, index) => {
        console.log(`\n--- Duplicate Transaction ${index + 1} ---`);
        console.log(JSON.stringify(txn, null, 2));
      });
      
      console.log("\n⚠️ ========================================\n");
    }

    console.log(`💾 Backend: Prepared ${operations.length} new transactions to insert`);
    console.log(`⚠️ Backend: Ignored ${duplicateTransactions.length} duplicate transactions`);

    // Insert new transactions
    if (operations.length > 0) {
      await Transaction.bulkWrite(operations, { ordered: false });
    }

    fs.unlinkSync(filePath);
    console.log("✅ Upload complete and file deleted");

    res.json({
      message: `Upload complete: ${operations.length} transactions processed`,
      duplicatesIgnored: duplicateTransactions.length,
      newTransactions: operations.length,
      totalProcessed: operations.length + duplicateTransactions.length
    });
  } catch (err) {
    console.error("❌ Backend Error:", err);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    res.status(500).json({ message: "Upload failed: " + err.message });
  }
};

// Unique Phones
export const getUniquePhones = async (req, res) => {
  try {
    const uniqueNumbers = await Transaction.distinct("MobileNumber");
    const data = await Promise.all(
      uniqueNumbers.map(async (num) => {
        const tx = await Transaction.findOne({ MobileNumber: num }).sort({ TransactionDate: 1 });
        return { number: num, name: tx?.MakerName || "Unknown" };
      })
    );
    res.json({ data });
  } catch {
    res.status(500).json({ message: "Failed to fetch phones" });
  }
};

export const getLedgerData = async (req, res) => {
  const { phones: phoneParam, from, to, all, type, subtype, export: isExport } = req.query;
  const page = Math.max(1, parseInt(req.query.page || "1", 10));
  const limit = Math.max(1, parseInt(req.query.limit || "20", 10));

  const exportMode = isExport === 'true';

  console.log("📥 Incoming Request ->", { phoneParam, from, to, all, type, subtype, page, limit, exportMode });

  try {
    let baseQuery = {};

    if (type) {
      baseQuery.TransactionType = type.toUpperCase();
    }

    if (phoneParam) {
      const phonesArray = phoneParam.split(',').map(p => p.trim());
      if (phonesArray.length > 0) {
        baseQuery.MobileNumber = { $in: phonesArray };
        console.log("🔎 Filtering by Multiple Phones:", phonesArray);
      }
    } else if (all === "full") {
      console.log("🔎 Fetching ALL transactions (no filters applied)");
    } else if (all === "true") {
      const today = new Date().toISOString().split("T")[0];
      baseQuery.TransactionDate = {
        $gte: new Date(`${today}T00:00:00Z`),
        $lte: new Date(`${today}T23:59:59Z`),
      };
      console.log("🔎 Fetching ALL transactions for today:", today);
    } else {
      console.warn("⚠️ No phones or all provided in query");
      return res.status(400).json({ message: "Phones or all required" });
    }

    if (from && to) {
      baseQuery.TransactionDate = {
        $gte: new Date(`${from}T00:00:00Z`),
        $lte: new Date(`${to}T23:59:59Z`),
      };
      console.log("📅 Date Range Applied:", baseQuery.TransactionDate);
    }

    let query = { ...baseQuery };
    if (subtype) {
      if (subtype === "added_money") {
        query.TransactionCategory = { $regex: "added money", $options: "i" };
      } else if (subtype === "credit_other") {
        query.TransactionCategory = { $not: { $regex: "added money", $options: "i" } };
      } else if (subtype === "bajaj") {
        query.RecipientNameNormalized = "bajajfinserv";
      } else if (subtype === "others") {
        query.RecipientNameNormalized = { $ne: "bajajfinserv" };
      }
    }

    console.log("🔍 Final Mongo Query ->", JSON.stringify(query));

    let totalRecords;
    let totalPages;
    let pageRows;
    let formatted;

    if (exportMode) {
      const allRows = await Transaction.find(query).sort({ TransactionDate: -1 }).lean();
      formatted = allRows.map((t, index) => ({
        Index: index + 1,
        ...t,
        formattedDate: t.TransactionDate
          ? new Date(t.TransactionDate).toISOString().replace("T", " ").split(".")[0]
          : "",
        Name: t.MakerName || "", 
        Credit: (t.TransactionType === "CREDIT") ? Number(t.TotalTransactionAmount || 0) : 0, 
        Debit: (t.TransactionType === "DEBIT") ? Number(t.TotalTransactionAmount || 0) : 0, 
        RecipientName: (t.TransactionType === "CREDIT") ? (t.MakerName || "") : (t.RecipientNameNormalized || ""),
        FinalTransactedAmount: 0, // Not used in export
        TransactionID: t.TransactionID,
        Type: t.TransactionType,
        RunningBalance: t.RunningBalance
      }));
      totalRecords = formatted.length;
      totalPages = 1;
      pageRows = formatted;
    } else {
      totalRecords = await Transaction.countDocuments(query);
      totalPages = Math.max(1, Math.ceil(totalRecords / limit));
      console.log(`📦 totalRecords=${totalRecords}, totalPages=${totalPages}`);

      const skip = (page - 1) * limit;
      pageRows = await Transaction.find(query)
        .sort({ TransactionDate: -1 })
        .skip(skip)
        .limit(limit)
        .lean();

      console.log(`✅ Fetched pageRows: ${pageRows.length} (page ${page})`);

      formatted = pageRows.map((t, idx) => ({
        Index: (page - 1) * limit + idx + 1,
         
        ...t,
        formattedDate: t.TransactionDate
          ? new Date(t.TransactionDate).toISOString().replace("T", " ").split(".")[0]
          : "",
        Name: t.MakerName || "", 
        Credit: (t.TransactionType === "CREDIT") ? Number(t.TotalTransactionAmount || 0) : 0, 
        Debit: (t.TransactionType === "DEBIT") ? Number(t.TotalTransactionAmount || 0) : 0, 
        RecipientName: (t.TransactionType === "CREDIT") ? (t.MakerName || "") : (t.RecipientNameNormalized || ""),
        FinalTransactedAmount: 0, // Will be set later
        TransactionID: t.TransactionID,
        Type: t.TransactionType,
        RunningBalance: t.RunningBalance
      }));
    }

    const allRowsProjection = await Transaction.find(query)
      .select("TransactionID TransactionType TotalTransactionAmount RecipientNameNormalized RunningBalance MakerName TransactionDate TransactionCategory")
      .lean();

    console.log(`🔢 Fetched allRowsProjection: ${allRowsProjection.length} for totals calc`);

    let totalCredits = 0;
    let totalDebits = 0;
    let totalCreditTx = 0;
    let totalDebitTx = 0;
    let debitToBajaj = 0;
    const debitMap = {};

    allRowsProjection.forEach((r) => {
      const amt = Number(r.TotalTransactionAmount || 0);
      const type = (r.TransactionType || "").toUpperCase();

      if (type === "DEBIT") {
        totalDebits += amt;
        totalDebitTx += 1;
        debitMap[r.TransactionID] = (debitMap[r.TransactionID] || 0) + amt;
        if ((r.RecipientNameNormalized || "").toLowerCase() === "bajajfinserv") {
          debitToBajaj += 1;
        }
      } else if (type === "CREDIT") {
        totalCredits += amt;
        totalCreditTx += 1;
      }
    });

    const debitToOthers = totalDebitTx - debitToBajaj;
    let finalTransactedAmount = totalDebits - totalCredits;

    let openingBalance = null;
    let closingBalance = null;
    if (allRowsProjection.length) {
      const sortedByDate = allRowsProjection
        .filter(r => r.TransactionDate)
        .sort((a, b) => new Date(a.TransactionDate) - new Date(b.TransactionDate));
      if (sortedByDate.length) {
        closingBalance = Number(sortedByDate[sortedByDate.length - 1].RunningBalance || 0);
        const firstTx = sortedByDate[0];
        const firstAmt = Number(firstTx.TotalTransactionAmount || 0);
        const firstType = (firstTx.TransactionType || "").toUpperCase();
        let earliestRunning = Number(firstTx.RunningBalance || 0);
        if (firstType === "DEBIT") {
          openingBalance = earliestRunning + firstAmt;
        } else if (firstType === "CREDIT") {
          openingBalance = earliestRunning - firstAmt;
        } else {
          openingBalance = earliestRunning;
        }
      }
    }

    console.log("📊 Totals computed:", {
      totalCredits,
      totalDebits,
      totalCreditTx,
      totalDebitTx,
      debitToBajaj,
      debitToOthers,
      finalTransactedAmount,
      openingBalance,
      closingBalance,
    });

    // ✅ ALWAYS compute subtype stats from baseQuery (independent of type filter)
    let subTypeStats = {
      added_money: { count: 0, sum: 0 },
      credit_other: { count: 0, sum: 0 },
      bajaj: { count: 0, sum: 0 },
      others: { count: 0, sum: 0 },
    };

    // Fetch all transactions matching baseQuery (without type/subtype filters)
    const baseQueryForStats = { ...baseQuery };
    delete baseQueryForStats.TransactionType; // Remove type filter for stats

    const statsProjection = await Transaction.find(baseQueryForStats)
      .select("TransactionID TransactionType TotalTransactionAmount RecipientNameNormalized TransactionCategory")
      .lean();

    console.log(`🔢 Fetched statsProjection: ${statsProjection.length} for subtype stats`);

    // Compute credit stats
    let addedCount = 0;
    let addedSum = 0;
    let otherCount = 0;
    let otherSum = 0;

    // Compute debit stats
    let bajajCount = 0;
    let bajajSum = 0;
    let othersCount = 0;
    let othersSum = 0;

    statsProjection.forEach((r) => {
      const txType = (r.TransactionType || "").toUpperCase();
      const amt = Number(r.TotalTransactionAmount || 0);

      if (txType === "CREDIT") {
        const cat = r.TransactionCategory || "";
        const isAdded = /added money/i.test(cat);
        if (isAdded) {
          addedCount++;
          addedSum += amt;
        } else {
          otherCount++;
          otherSum += amt;
        }
      } else if (txType === "DEBIT") {
        const norm = (r.RecipientNameNormalized || "").toLowerCase();
        if (norm === "bajajfinserv") {
          bajajCount++;
          bajajSum += amt;
        } else {
          othersCount++;
          othersSum += amt;
        }
      }
    });

    subTypeStats = {
      added_money: { count: addedCount, sum: addedSum },
      credit_other: { count: otherCount, sum: otherSum },
      bajaj: { count: bajajCount, sum: bajajSum },
      others: { count: othersCount, sum: othersSum },
    };

    console.log("📊 Subtype Stats computed:", subTypeStats);

    if (!exportMode) {
      formatted.forEach(f => {
        f.FinalTransactedAmount = finalTransactedAmount;
      });
    }

    res.json({
      data: formatted,
      page: exportMode ? 1 : page,
      limit,
      totalRecords,
      totalPages,
      totals: {
        totalCredits,
        totalDebits,
        totalCreditTx,
        totalDebitTx,
        debitToBajaj,
        debitToOthers,
        finalTransactedAmount,
        openingBalance,
        closingBalance,
      },
      subTypeStats,
    });
  } catch (err) {
    console.error("❌ Ledger error:", err);
    res.status(500).json({ message: "Failed to fetch ledger", error: err.message });
  }
};