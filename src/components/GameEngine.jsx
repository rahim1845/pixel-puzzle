"use client";
import React, { useRef, useEffect, useState } from "react";
import { initializeHandTracking } from "@/lib/handTracking";
import { playClickSound, playSnapSound, playGestureSound } from "@/lib/audio";

function getDistance(p1, p2) {
  return Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2));
}

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17]
];

export default function GameEngine({ isMultiplayer = false, socket = null, roomId = null }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isModelReady, setIsModelReady] = useState(false);
  const [landmarker, setLandmarker] = useState(null);
  
  const [gameState, setGameState] = useState("FRAMING");
  const [timer, setTimer] = useState(0);
  const [activeFilter, setActiveFilter] = useState("none");

  const puzzlePieces = useRef([]);
  const draggedPiece = useRef(null);
  const stateRef = useRef("FRAMING");
  const startTimeRef = useRef(null);
  
  const opponentPieces = useRef({});
  const [opponentWon, setOpponentWon] = useState(false);

  const mousePosRef = useRef({ x: 0, y: 0 });
  const isMouseDownRef = useRef(false);
  const mouseFrameStartRef = useRef(null);
  const mouseFrameEndRef = useRef(null);

  const handlePointerDown = (e) => {
    isMouseDownRef.current = true;
    updateMousePos(e);
    if (stateRef.current === "FRAMING") mouseFrameStartRef.current = { ...mousePosRef.current };
  };

  const handlePointerMove = (e) => updateMousePos(e);

  const handlePointerUp = () => {
    isMouseDownRef.current = false;
    if (mouseFrameStartRef.current) mouseFrameEndRef.current = { ...mousePosRef.current };
  };

  const updateMousePos = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    mousePosRef.current = {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    };
  };

  useEffect(() => {
    if (!isMultiplayer || !socket) return;

    socket.on("opponent-piece-moved", ({ pieceId, x, y, isSnapped }) => {
      opponentPieces.current[pieceId] = { x, y, isSnapped };
    });

    socket.on("opponent-won", () => {
      setOpponentWon(true);
      setGameState("LOST");
    });

    return () => {
      socket.off("opponent-piece-moved");
      socket.off("opponent-won");
    };
  }, [isMultiplayer, socket]);

  useEffect(() => {
    stateRef.current = gameState;
  }, [gameState]);

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { width: 1280, height: 720 } 
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.addEventListener("loadeddata", () => {
          setIsCameraReady(true);
        });
      }
    } catch (err) {
      console.error("Camera error:", err);
    }
  };

  useEffect(() => {
    async function loadModel() {
      const lm = await initializeHandTracking();
      setLandmarker(lm);
      setIsModelReady(true);
    }
    loadModel();
  }, []);

  useEffect(() => {
    if (!isCameraReady || !isModelReady) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const video = videoRef.current;
    let animationFrameId;
    let lastVideoTime = -1;
    let lastCachedResults = null;

    const renderLoop = async () => {
      const sysTime = performance.now();

      if (video.currentTime !== lastVideoTime && video.videoWidth > 0 && video.videoHeight > 0) {
        lastVideoTime = video.currentTime;
        lastCachedResults = landmarker.detectForVideo(video, sysTime);
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (stateRef.current === "FRAMING") {
        ctx.save();
        ctx.scale(-1, 1);
        ctx.translate(-canvas.width, 0);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        ctx.restore();

        let isSnapping = false;
        let boxCenter = null;
        let boxSize = 0;

        if (lastCachedResults && lastCachedResults.landmarks && lastCachedResults.landmarks.length >= 2) {
          const h1 = lastCachedResults.landmarks[0];
          const h2 = lastCachedResults.landmarks[1];
          
          const h1Index = h1[8];
          const h2Index = h2[8];
          const h1Thumb = h1[4];
          const h2Thumb = h2[4];

          const dist = getDistance(h1Index, h2Index);
          boxSize = dist * canvas.width * 1.2; 
          
          boxCenter = {
            x: (h1Index.x + h2Index.x) / 2,
            y: (h1Index.y + h2Index.y) / 2
          };

          const pinch1 = getDistance(h1Index, h1Thumb) < 0.04;
          const pinch2 = getDistance(h2Index, h2Thumb) < 0.04;
          
          if (pinch1 && pinch2) {
            isSnapping = true;
          }
        } else if (isMouseDownRef.current && mouseFrameStartRef.current) {
          const start = mouseFrameStartRef.current;
          const end = mousePosRef.current;
          const bx = Math.min(start.x, end.x);
          const by = Math.min(start.y, end.y);
          const bw = Math.abs(end.x - start.x);
          const bh = Math.abs(end.y - start.y);
          ctx.strokeStyle = "rgba(255, 255, 255, 0.8)";
          ctx.lineWidth = 2;
          ctx.strokeRect(bx, by, bw, bh);
        } else if (mouseFrameEndRef.current && mouseFrameStartRef.current) {
          const start = mouseFrameStartRef.current;
          const end = mouseFrameEndRef.current;
          const bw = Math.abs(end.x - start.x);
          const bh = Math.abs(end.y - start.y);
          if (bw > 50 && bh > 50) {
            const cx = (start.x + end.x) / 2;
            const cy = (start.y + end.y) / 2;
            boxCenter = { x: 1 - (cx / canvas.width), y: cy / canvas.height };
            boxSize = Math.max(bw, bh);
            isSnapping = true;
          }
          mouseFrameStartRef.current = null;
          mouseFrameEndRef.current = null;
        }

        if (isSnapping && boxCenter && boxSize > 100) {
          const screenCenterX = canvas.width - (boxCenter.x * canvas.width);
          const screenCenterY = boxCenter.y * canvas.height;
          const sx = Math.max(0, screenCenterX - boxSize / 2);
          const sy = Math.max(0, screenCenterY - boxSize / 2);
          const size = Math.min(boxSize, canvas.width - sx, canvas.height - sy);

          if (size > 50) {
            const imageData = ctx.getImageData(sx, sy, size, size);
            
            const cols = 3;
            const rows = 3;
            const pieceW = size / cols;
            const pieceH = size / rows;
            
            const tempCanvas = document.createElement("canvas");
            tempCanvas.width = size;
            tempCanvas.height = size;
            const tempCtx = tempCanvas.getContext("2d");
            tempCtx.putImageData(imageData, 0, 0);

            const pieces = [];
            for (let r = 0; r < rows; r++) {
              for (let c = 0; c < cols; c++) {
                const pCanvas = document.createElement("canvas");
                pCanvas.width = pieceW;
                pCanvas.height = pieceH;
                const pCtx = pCanvas.getContext("2d");
                pCtx.drawImage(tempCanvas, c * pieceW, r * pieceH, pieceW, pieceH, 0, 0, pieceW, pieceH);
                
                pieces.push({
                  id: `${r}-${c}`,
                  img: pCanvas,
                  w: pieceW,
                  h: pieceH,
                  targetX: (canvas.width - size) / 2 + c * pieceW,
                  targetY: (canvas.height - size) / 2 + r * pieceH,
                  x: Math.random() * (canvas.width - pieceW),
                  y: Math.random() * (canvas.height - pieceH),
                });
              }
            }
            puzzlePieces.current = pieces;
            stateRef.current = "PLAYING";
            setGameState("PLAYING");
            startTimeRef.current = performance.now();
          }
        }

        if (lastCachedResults && lastCachedResults.landmarks) {
          for (const landmarks of lastCachedResults.landmarks) {
            ctx.fillStyle = "#39ff14";
            ctx.strokeStyle = "#000000";
            ctx.lineWidth = 2;

            // Draw thick lines between joints
            ctx.save();
            ctx.strokeStyle = "rgba(57, 255, 20, 0.5)";
            ctx.lineWidth = 4;
            HAND_CONNECTIONS.forEach(([i, j]) => {
              const p1 = landmarks[i];
              const p2 = landmarks[j];
              ctx.beginPath();
              ctx.moveTo(canvas.width - (p1.x * canvas.width), p1.y * canvas.height);
              ctx.lineTo(canvas.width - (p2.x * canvas.width), p2.y * canvas.height);
              ctx.stroke();
            });
            ctx.restore();

            for (const landmark of landmarks) {
              const lx = canvas.width - (landmark.x * canvas.width);
              const ly = landmark.y * canvas.height;
              ctx.fillRect(lx - 4, ly - 4, 8, 8);
              ctx.strokeRect(lx - 4, ly - 4, 8, 8);
            }
          }
        }

        if (boxCenter && boxSize > 0) {
          const screenCenterX = canvas.width - (boxCenter.x * canvas.width);
          const boxY = boxCenter.y * canvas.height - boxSize / 2;
          const screenBoxX = screenCenterX - boxSize / 2;
          ctx.strokeStyle = "#39ff14"; // Green framing box
          ctx.lineWidth = 4;
          ctx.strokeRect(screenBoxX, boxY, boxSize, boxSize);
        }

      } else if (stateRef.current === "PLAYING" || stateRef.current === "WON") {
        ctx.save();
        ctx.filter = "blur(20px) brightness(0.5)";
        ctx.scale(-1, 1);
        ctx.translate(-canvas.width, 0);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        ctx.restore();

        if (stateRef.current === "PLAYING") {
          const elapsed = Math.floor((sysTime - startTimeRef.current) / 1000);
          setTimer(elapsed);

          puzzlePieces.current.forEach(p => {
            // Dark background for empty grid slot
            ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
            ctx.fillRect(p.targetX, p.targetY, p.w, p.h);
            
            // Chunky inner grid lines
            ctx.strokeStyle = "#000000";
            ctx.lineWidth = 4;
            ctx.strokeRect(p.targetX, p.targetY, p.w, p.h);
            
            // Subtle pixel bevel
            ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
            ctx.lineWidth = 2;
            ctx.strokeRect(p.targetX + 2, p.targetY + 2, p.w - 4, p.h - 4);
          });

          let handCursor = null;
          let isPinching = false;
          let isReleasing = false;
          let isMouseDrag = false;

          if (isMouseDownRef.current) {
            handCursor = { x: mousePosRef.current.x, y: mousePosRef.current.y };
            isPinching = true;
            isMouseDrag = true;
          } else if (draggedPiece.current && draggedPiece.current.isMouseDrag) {
            handCursor = { x: mousePosRef.current.x, y: mousePosRef.current.y };
            isPinching = false;
            isReleasing = true;
            isMouseDrag = true;
          } else if (lastCachedResults && lastCachedResults.landmarks.length > 0) {
            let domHand = lastCachedResults.landmarks[0];
            
            for (let h of lastCachedResults.landmarks) {
              const t = { x: h[4].x * canvas.width, y: h[4].y * canvas.height };
              const i = { x: h[8].x * canvas.width, y: h[8].y * canvas.height };
              if (getDistance(t, i) < 0.06) {
                domHand = h;
                isPinching = true;
                break;
              }
            }

            const h1Index = domHand[8];
            const h1Thumb = domHand[4];
            
            handCursor = {
              x: canvas.width - (h1Index.x * canvas.width),
              y: h1Index.y * canvas.height
            };
            
            const pinchDist = getDistance(h1Index, h1Thumb);
            const pinchThreshold = draggedPiece.current ? 0.08 : 0.04;
            isPinching = pinchDist < pinchThreshold;
            isReleasing = !isPinching && draggedPiece.current;
            
            if (handCursor && !isMouseDrag) {
              ctx.save();
              
              ctx.fillStyle = isPinching ? "#ffffff" : "#39ff14";
              ctx.strokeStyle = "#000000";
              ctx.lineWidth = 2;

              ctx.save();
              ctx.strokeStyle = isPinching ? "rgba(255, 255, 255, 0.6)" : "rgba(57, 255, 20, 0.5)";
              ctx.lineWidth = 4;
              HAND_CONNECTIONS.forEach(([i, j]) => {
                const p1 = domHand[i];
                const p2 = domHand[j];
                ctx.beginPath();
                ctx.moveTo(canvas.width - (p1.x * canvas.width), p1.y * canvas.height);
                ctx.lineTo(canvas.width - (p2.x * canvas.width), p2.y * canvas.height);
                ctx.stroke();
              });
              ctx.restore();

              for (const landmark of domHand) {
                const lx = canvas.width - (landmark.x * canvas.width);
                const ly = landmark.y * canvas.height;
                ctx.fillRect(lx - 4, ly - 4, 8, 8);
                ctx.strokeRect(lx - 4, ly - 4, 8, 8);
              }
              ctx.restore();
            }
          }

          if (!draggedPiece.current) {
            if (isPinching && handCursor) {
              for (let i = puzzlePieces.current.length - 1; i >= 0; i--) {
                const p = puzzlePieces.current[i];
                if (handCursor.x >= p.x && handCursor.x <= p.x + p.w &&
                    handCursor.y >= p.y && handCursor.y <= p.y + p.h) {
                  playGestureSound();
                  draggedPiece.current = { piece: p, offsetX: p.x - handCursor.x, offsetY: p.y - handCursor.y, isMouseDrag };
                  puzzlePieces.current.splice(i, 1);
                  puzzlePieces.current.push(p);
                  break;
                }
              }
            }
          } else {
            if (handCursor) {
              draggedPiece.current.piece.x = handCursor.x + draggedPiece.current.offsetX;
              draggedPiece.current.piece.y = handCursor.y + draggedPiece.current.offsetY;
            }

            if (isMultiplayer && socket) {
              socket.emit("piece-moved", { 
                roomId, 
                pieceId: draggedPiece.current.piece.id, 
                x: draggedPiece.current.piece.x, 
                y: draggedPiece.current.piece.y, 
                isSnapped: false 
              });
            }

            if (isReleasing) {
              const p = draggedPiece.current.piece;
              const distToTarget = Math.sqrt(Math.pow(p.x - p.targetX, 2) + Math.pow(p.y - p.targetY, 2));
              if (distToTarget < 50) {
                const wasSnapped = p.x === p.targetX && p.y === p.targetY;
                p.x = p.targetX;
                p.y = p.targetY;
                if (!wasSnapped) playSnapSound();
              }
              
              if (isMultiplayer && socket) {
                socket.emit("piece-moved", { 
                  roomId, 
                  pieceId: p.id, 
                  x: p.x, 
                  y: p.y, 
                  isSnapped: (p.x === p.targetX && p.y === p.targetY) 
                });
              }
              
              draggedPiece.current = null;

              const allSnapped = puzzlePieces.current.every(piece => piece.x === piece.targetX && piece.y === piece.targetY);
              if (allSnapped) {
                stateRef.current = "WON";
                setGameState("WON");
                if (isMultiplayer && socket) {
                  socket.emit("puzzle-completed", roomId);
                }
              }
            }
          }

          puzzlePieces.current.forEach(p => {
            ctx.drawImage(p.img, p.x, p.y);
            
            const isSnapped = p.x === p.targetX && p.y === p.targetY;
            if (!isSnapped) {
              // Chunky brick border for moving pieces
              ctx.strokeStyle = "#000000";
              ctx.lineWidth = 4;
              ctx.strokeRect(p.x, p.y, p.w, p.h);
              
              ctx.strokeStyle = "#ffffff"; // White until it fits
              ctx.lineWidth = 2;
              ctx.strokeRect(p.x + 2, p.y + 2, p.w - 4, p.h - 4);
            } else {
              ctx.strokeStyle = "#000000";
              ctx.lineWidth = 4;
              ctx.strokeRect(p.x, p.y, p.w, p.h);

              ctx.strokeStyle = "#39ff14"; // Green when snapped
              ctx.lineWidth = 2;
              ctx.strokeRect(p.x + 2, p.y + 2, p.w - 4, p.h - 4);
            }
          });

          if (isMultiplayer) {
            let snappedCount = 0;
            for (const id in opponentPieces.current) {
              if (opponentPieces.current[id].isSnapped) snappedCount++;
            }
            
            ctx.fillStyle = "#d93838";
            ctx.font = "24px 'VT323', monospace";
            ctx.textAlign = "right";
            ctx.fillText(`P2 PROGRESS: ${snappedCount}/9`, canvas.width - 30, 40);
          }
        } else {
          puzzlePieces.current.forEach(p => {
            ctx.drawImage(p.img, p.targetX, p.targetY);
          });
          
          const puzzleW = puzzlePieces.current[0].w * 3;
          const puzzleH = puzzlePieces.current[0].h * 3;
          ctx.strokeStyle = "rgba(255, 255, 255, 0.4)";
          ctx.lineWidth = 2;
          ctx.strokeRect(puzzlePieces.current[0].targetX, puzzlePieces.current[0].targetY, puzzleW, puzzleH);
        }
      }

      animationFrameId = requestAnimationFrame(renderLoop);
    };

    renderLoop();

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [isCameraReady, isModelReady, landmarker]);

  const formatTime = (secs) => {
    const m = Math.floor(secs / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  return (
    <div 
      className="retro-crt"
      style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden', background: 'var(--retro-bg)', fontFamily: 'var(--font-pixel)', touchAction: 'none', userSelect: 'none' }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    >
      <video ref={videoRef} autoPlay playsInline muted style={{ display: 'none' }} />
      
      {!isCameraReady ? (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', zIndex: 20, background: 'var(--retro-bg)' }}>
          <div className="retro-window" style={{ width: '400px' }}>
            <div className="retro-titlebar">
              <h3 className="retro-title-text">CAMERA SETUP</h3>
              <div className="retro-close-btn" onClick={() => { window.location.href = '/' }}>X</div>
            </div>
            <div style={{ padding: '40px', display: 'flex', flexDirection: 'column', alignItems: 'center', background: 'var(--retro-window-bg)' }}>
              <button className="retro-btn-start" onClick={() => { startCamera(); playClickSound(); }} disabled={!isModelReady} style={{ width: '100%' }}>
                {isModelReady ? "ENABLE CAM" : "LOADING..."}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <canvas 
            ref={canvasRef} 
            width={1280} 
            height={720} 
            style={{ width: '100%', height: '100%', objectFit: 'cover', filter: activeFilter }} 
          />

          <div className="retro-viewfinder">
            <div className="vf-corner vf-tl"></div>
            <div className="vf-corner vf-tr"></div>
            <div className="vf-corner vf-bl"></div>
            <div className="vf-corner vf-br"></div>
            <div className="vf-crosshair"></div>
            <div className="vf-rec">
              <div className="vf-dot"></div>
              LIVE
            </div>
          </div>
          <div style={{ position: 'absolute', top: 40, left: 0, right: 0, textAlign: 'center', zIndex: 10, pointerEvents: 'none', display: 'flex', justifyContent: 'center' }}>
            {gameState === "FRAMING" && (
              <div className="retro-window">
                <div className="retro-titlebar">
                  <h3 className="retro-title-text" style={{ margin: 0 }}>INFO</h3>
                </div>
                <div className="retro-panel" style={{ padding: '10px 20px', textAlign: 'center' }}>
                  <h3 style={{ color: 'var(--retro-text)', fontSize: 'var(--text-lg)', margin: 0, textTransform: 'uppercase' }}>RAISE HANDS & PINCH</h3>
                </div>
              </div>
            )}
            {gameState === "PLAYING" && (
              <div className="retro-window">
                <div className="retro-titlebar">
                  <h3 className="retro-title-text" style={{ margin: 0 }}>TIMER</h3>
                </div>
                <div className="retro-panel" style={{ padding: '10px 20px', textAlign: 'center' }}>
                  <h3 style={{ color: 'var(--retro-text)', fontSize: 'var(--text-xl)', margin: 0 }}>{formatTime(timer)}</h3>
                </div>
              </div>
            )}
          </div>
          
          <div style={{ position: 'absolute', bottom: 30, left: 30, zIndex: 10, pointerEvents: 'none' }}>
            <div className="retro-window">
              <div className="retro-titlebar">
                <h3 className="retro-title-text" style={{ margin: 0 }}>GUIDE.TXT</h3>
                <div className="retro-close-btn" style={{ width: 16, height: 16, fontSize: '10px', lineHeight: '16px' }}>_</div>
              </div>
              <div className="retro-panel" style={{ padding: '15px' }}>
                <ul style={{ color: 'var(--retro-text)', fontSize: 'var(--text-base)', listStyle: 'none', lineHeight: 1.8 }}>
                  <li>1. RAISE HANDS</li>
                  <li>2. PINCH INDEX+THUMB</li>
                  <li>3. FRAME FACE TO START</li>
                  <li>4. PINCH TO DRAG</li>
                </ul>
              </div>
            </div>
          </div>

          <div style={{ position: 'absolute', bottom: 30, right: 30, zIndex: 10 }}>
            <div className="retro-window" style={{ width: '200px' }}>
              <div className="retro-titlebar">
                <h3 className="retro-title-text" style={{ margin: 0 }}>FILTERS.EXE</h3>
                <div className="retro-close-btn" style={{ width: 16, height: 16, fontSize: '10px', lineHeight: '16px' }}>_</div>
              </div>
              <div className="retro-panel" style={{ padding: '15px' }}>
                <ul style={{ color: 'var(--retro-text)', fontSize: 'var(--text-base)', listStyle: 'none', lineHeight: 1.8 }}>
                  <li className={`retro-list-btn ${activeFilter === 'none' ? 'active' : ''}`} onClick={() => { setActiveFilter('none'); playClickSound(); }}>&gt; NORMAL</li>
                  <li className={`retro-list-btn ${activeFilter === 'sepia(0.8)' ? 'active' : ''}`} onClick={() => { setActiveFilter('sepia(0.8)'); playClickSound(); }}>&gt; SEPIA</li>
                  <li className={`retro-list-btn ${activeFilter === 'grayscale(1) contrast(1.2)' ? 'active' : ''}`} onClick={() => { setActiveFilter('grayscale(1) contrast(1.2)'); playClickSound(); }}>&gt; B & W</li>
                  <li className={`retro-list-btn ${activeFilter === 'hue-rotate(90deg) saturate(2)' ? 'active' : ''}`} onClick={() => { setActiveFilter('hue-rotate(90deg) saturate(2)'); playClickSound(); }}>&gt; CYBER</li>
                </ul>
              </div>
            </div>
          </div>

          {(gameState === "WON" || gameState === "LOST") && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 20, backgroundColor: 'rgba(0,0,0,0.5)' }}>
              <div className="retro-window" style={{ width: '450px' }}>
                <div className="retro-titlebar">
                  <h3 className="retro-title-text">WARNING</h3>
                  <div className="retro-close-btn">X</div>
                </div>
                <div style={{ padding: '40px', display: 'flex', flexDirection: 'column', alignItems: 'center', background: 'var(--retro-window-bg)', textAlign: 'center' }}>
                  <h3 style={{ fontSize: 'var(--text-3xl)', marginBottom: '20px', color: gameState === "WON" ? 'var(--retro-green)' : 'var(--retro-blue)', textShadow: '2px 2px 0px #000' }}>
                    {gameState === "WON" ? "YOU WIN!" : "P2 WON!"}
                  </h3>
                  <div className="retro-panel" style={{ marginBottom: '30px', width: '100%' }}>
                    <h4 style={{ margin: 0, color: 'var(--retro-text)' }}>
                      TIME: <span>{formatTime(timer)}</span>
                    </h4>
                  </div>
                  <div style={{ display: 'flex', gap: '15px', width: '100%' }}>
                    <button className="retro-btn-grey" style={{ flex: 1 }} onClick={() => {
                      if (isMultiplayer) window.location.href = '/play/multi';
                      else window.location.reload();
                    }}>
                      RETRY
                    </button>
                    <button className="retro-btn-grey" style={{ flex: 1 }} onClick={() => {
                      window.location.href = '/';
                    }}>
                      QUIT
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
