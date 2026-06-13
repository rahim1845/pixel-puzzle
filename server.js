const { createServer } = require("http");
const { parse } = require("url");
const next = require("next");
const { Server } = require("socket.io");

const dev = process.env.NODE_ENV !== "production";
const hostname = "localhost";
const port = parseInt(process.env.PORT, 10) || (process.argv.includes('-p') ? parseInt(process.argv[process.argv.indexOf('-p') + 1], 10) : 9696);

const app = next({ dev, hostname, port });
const handler = app.getRequestHandler();

app.prepare().then(() => {
  const httpServer = createServer((req, res) => {
    const parsedUrl = parse(req.url, true);
    handler(req, res, parsedUrl);
  });

  const io = new Server(httpServer);

  // In-memory room tracking
  const rooms = {};
  let waitingPlayerSocket = null;

  io.on("connection", (socket) => {
    console.log("Client connected:", socket.id);

    socket.on("find-match", () => {
      if (waitingPlayerSocket && waitingPlayerSocket.id !== socket.id) {
        // Match found!
        const roomId = "room-" + waitingPlayerSocket.id;
        socket.join(roomId);
        waitingPlayerSocket.join(roomId);
        
        rooms[roomId] = { players: [waitingPlayerSocket.id, socket.id] };
        
        waitingPlayerSocket.emit("room-joined", { roomId, isHost: true });
        socket.emit("room-joined", { roomId, isHost: false });
        
        io.to(roomId).emit("game-start");
        
        waitingPlayerSocket = null; // Clear waiting player
      } else {
        // Wait for match
        waitingPlayerSocket = socket;
      }
    });

    socket.on("piece-moved", ({ roomId, pieceId, x, y, isSnapped }) => {
      socket.to(roomId).emit("opponent-piece-moved", { pieceId, x, y, isSnapped });
    });
    
    socket.on("puzzle-completed", (roomId) => {
      socket.to(roomId).emit("opponent-won");
    });

    socket.on("disconnect", () => {
      console.log("Client disconnected:", socket.id);
      if (waitingPlayerSocket && waitingPlayerSocket.id === socket.id) {
        waitingPlayerSocket = null;
      }
      for (const roomId in rooms) {
        const index = rooms[roomId].players.indexOf(socket.id);
        if (index !== -1) {
          rooms[roomId].players.splice(index, 1);
          socket.to(roomId).emit("opponent-disconnected");
          delete rooms[roomId]; // Clean up room
        }
      }
    });
  });

  httpServer
    .once("error", (err) => {
      console.error(err);
      process.exit(1);
    })
    .listen(port, () => {
      console.log(`> Ready on http://${hostname}:${port}`);
    });
});
