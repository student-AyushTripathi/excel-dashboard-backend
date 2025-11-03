

import express from "express";  
// import mongoose from "mongoose"; 
import cookieParser from "cookie-parser";  
import cors from "cors"; 
import excelRoutes from "./routes/excelRoutes.js";


const app = express(); 

// ✅ Middlewares
app.use(
  cors({
    origin: process.env.CORS_ORIGIN,
    credentials: true,
  })
);
app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: true, limit: "16kb" }));
app.use(express.static("public"));
app.use(cookieParser());

// ✅ Routes
app.use("/api", excelRoutes);
app.use("/demo",()=>{
  
  console.log("this is starting demo api");
 // return res.status(200).json({message:"demo api is working"})
  
})
export {app}