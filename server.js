const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const mongoose = require('mongoose');

// FIXED: Removed the replicaSet ID to ensure smooth connection
const MONGO_URI = "mongodb://rashishmech_db_user:nnrUNd7zoFovvh0k@ac-tckjiej-shard-00-00.ec2j42i.mongodb.net:27017,ac-tckjiej-shard-00-01.ec2j42i.mongodb.net:27017,ac-tckjiej-shard-00-02.ec2j42i.mongodb.net:27017/?ssl=true&authSource=admin&appName=BakBak";

mongoose.connect(MONGO_URI)
  .then(() => console.log('🇮🇳 Connected to MongoDB Database in Mumbai!'))
  .catch((err) => console.log('🚨 Database connection error:', err));

const userSchema = new mongoose.Schema({
  phoneNumber: { type: String, unique: true },
  publicKey: String,
});
const User = mongoose.model('User', userSchema);

const messageSchema = new mongoose.Schema({
  id: String,
  roomId: String, // 🔑 NEW: Which private room does this belong to?
  text: String,
  nonce: String,
  sender: String,
  time: String,
});

// 🛠️ FIXED: Only declaring "Message" once!
const Message = mongoose.model('Message', messageSchema);

// 🧹 TEMPORARY: Wipe old broken messages one last time!
Message.deleteMany({}).then(() => console.log("🧹 Wiped DB for Private Rooms!"));

const app = express();
app.use(cors());
app.use(express.json()); 

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*", methods: ["GET", "POST"] } });

const otpStore = {}; 

app.post('/api/request-otp', (req, res) => {
  const { phoneNumber } = req.body;
  if (!phoneNumber) return res.status(400).send({ error: "Phone number required" });

  const otp = Math.floor(1000 + Math.random() * 9000).toString(); 
  otpStore[phoneNumber] = otp;

  console.log(`\n=========================================`);
  console.log(`📲 SMS TO ${phoneNumber}: Your BakBak verification code is: ${otp}`);
  console.log(`=========================================\n`);

  res.status(200).send({ message: "OTP sent successfully" });
});

app.post('/api/verify-otp', async (req, res) => {
  const { phoneNumber, otp, publicKey } = req.body;

  if (otpStore[phoneNumber] === otp) {
    try {
      await User.findOneAndUpdate(
        { phoneNumber },
        { phoneNumber, publicKey },
        { upsert: true, returnDocument: 'after' } 
      );
      delete otpStore[phoneNumber]; 
      res.status(200).send({ success: true });
    } catch (dbError) {
      console.log("🚨 Database Error during verification:", dbError);
      res.status(500).send({ success: false, message: "Database error. Check terminal." });
    }
  } else {
    res.status(401).send({ success: false, message: "Invalid verification code" });
  }
});

io.on('connection', async (socket) => {
  console.log(`🟢 A user connected! Device ID: ${socket.id}`);

  // 1. Listen for a user asking to join a specific private room
  socket.on('join_room', async (roomId) => {
    socket.join(roomId); // The server puts this phone into a private tunnel
    console.log(`🚪 User joined private room: ${roomId}`);
    
    try {
      // ONLY load messages that belong to this specific room
      const chatHistory = await Message.find({ roomId: roomId }).limit(50);
      socket.emit('load_history', chatHistory);
    } catch (error) {
      console.log("Error loading history:", error);
    }
  });

  socket.on('send_message', async (data) => {
    try {
      const newMessage = new Message(data);
      await newMessage.save();
    } catch (error) {
      console.log("Error saving to database:", error);
    }
    // 2. Broadcast the message ONLY to the person in the specific room!
    socket.to(data.roomId).emit('receive_message', data);
  });

  socket.on('disconnect', () => {
    console.log(`🔴 A user disconnected: ${socket.id}`);
  });
});

// ☁️ NEW: Cloud environments dynamically assign ports. We must listen to their port!
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🚀 BakBak Backend is LIVE on port ${PORT}`);
});