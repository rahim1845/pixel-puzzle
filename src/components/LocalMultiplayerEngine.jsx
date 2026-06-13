"use client";
import { useEffect, useRef, useState } from 'react';
import { initializeHandTracking } from '@/lib/handTracking';
import { playClickSound, playSnapSound, playGestureSound } from '@/lib/audio';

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

export default function LocalMultiplayerEngine() {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isModelReady, setIsModelReady] = useState(false);
  const [landmarker, setLandmarker] = useState(null);

  const [p1State, setP1State] = useState("FRAMING");
  const [p2State, setP2State] = useState("FRAMING");
  
  const [p1Timer, setP1Timer] = useState(0);
  const [p2Timer, setP2Timer] = useState(0);
  const [activeFilter, setActiveFilter] = useState("none");

  const p1StateRef = useRef("FRAMING");
  const p2StateRef = useRef("FRAMING");
  
  const p1StartTimeRef = useRef(null);
  const p2StartTimeRef = useRef(null);

  const p1Pieces = useRef([]);
  const p2Pieces = useRef([]);
  
  const p1Dragged = useRef(null);
  const p2Dragged = useRef(null);
  const engineStarted = useRef(false);

  const mousePosRef = useRef({ x: 0, y: 0 });
  const isMouseDownRef = useRef(false);
  const mouseFrameStartRef = useRef(null);
  const mouseFrameEndRef = useRef(null);

  const handlePointerDown = (e) => {
    isMouseDownRef.current = true;
    updateMousePos(e);
    if (p1StateRef.current === "FRAMING" || p2StateRef.current === "FRAMING") {
      mouseFrameStartRef.current = { ...mousePosRef.current };
    }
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

  useEffect(() => { p1StateRef.current = p1State; }, [p1State]);
  useEffect(() => { p2StateRef.current = p2State; }, [p2State]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (p1StateRef.current === "PLAYING" && p1StartTimeRef.current) {
        setP1Timer(Math.floor((Date.now() - p1StartTimeRef.current) / 1000));
      }
      if (p2StateRef.current === "PLAYING" && p2StartTimeRef.current) {
        setP2Timer(Math.floor((Date.now() - p2StartTimeRef.current) / 1000));
      }
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    async function loadModel() {
      const lm = await initializeHandTracking();
      setLandmarker(lm);
      setIsModelReady(true);
    }
    loadModel();
  }, []);

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { width: 1280, height: 720, facingMode: "user" } 
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.addEventListener("loadeddata", () => {
          setIsCameraReady(true);
        });
        videoRef.current.play().catch(e => console.log(e));
      }
    } catch (err) {
      console.error("Camera error:", err);
    }
  };

  useEffect(() => {
    if (!isCameraReady || !isModelReady || !landmarker) return;

    let animationFrameId;
    let lastVideoTime = -1;
    let lastCachedResults = null;

    const renderLoop = async () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas) return;

      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      let sysTime = performance.now();

      if (video.currentTime !== lastVideoTime && video.videoWidth > 0 && video.videoHeight > 0) {
        lastVideoTime = video.currentTime;
        lastCachedResults = landmarker.detectForVideo(video, sysTime);
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      
      // Draw clear video background (for FRAMING)
      ctx.save();
      ctx.scale(-1, 1);
      ctx.translate(-canvas.width, 0);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      ctx.restore();

      // Draw glassmorphism overlay for playing halves
      const p1Playing = p1StateRef.current !== "FRAMING";
      const p2Playing = p2StateRef.current !== "FRAMING";

      if (p1Playing || p2Playing) {
        ctx.save();
        ctx.beginPath();
        if (p1Playing) ctx.rect(0, 0, canvas.width / 2, canvas.height);
        if (p2Playing) ctx.rect(canvas.width / 2, 0, canvas.width / 2, canvas.height);
        ctx.clip();
        
        ctx.filter = "blur(20px) brightness(0.5)";
        ctx.scale(-1, 1);
        ctx.translate(-canvas.width, 0);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        ctx.restore();
      }

      // Draw center split line
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(canvas.width / 2, 0);
      ctx.lineTo(canvas.width / 2, canvas.height);
      ctx.stroke();

      if (lastCachedResults && lastCachedResults.landmarks) {
        let p1Hands = [];
        let p2Hands = [];

        lastCachedResults.landmarks.forEach((landmarks) => {
          const flippedX = 1.0 - landmarks[0].x;
          if (flippedX < 0.5) p1Hands.push(landmarks);
          else p2Hands.push(landmarks);
        });

        const mouseState = {
          pos: mousePosRef.current,
          isDown: isMouseDownRef.current,
          frameStart: mouseFrameStartRef.current,
          frameEnd: mouseFrameEndRef.current,
          consumeFrame: () => {
            mouseFrameStartRef.current = null;
            mouseFrameEndRef.current = null;
          }
        };

        processPlayer(
          1, p1Hands, ctx, canvas, video, 
          p1StateRef, setP1State, p1Pieces, p1Dragged, p1StartTimeRef,
          { xOffset: 0, color: "#2e5b9f", mouseState }
        );

        processPlayer(
          2, p2Hands, ctx, canvas, video, 
          p2StateRef, setP2State, p2Pieces, p2Dragged, p2StartTimeRef,
          { xOffset: canvas.width / 2, color: "#d93838", mouseState }
        );
      }

      animationFrameId = requestAnimationFrame(renderLoop);
    };

    function processPlayer(playerNum, hands, ctx, canvas, video, stateRef, setState, piecesRef, draggedRef, startTimeRef, config) {
      const color = config.color;

      // Draw Skeleton
      hands.forEach(landmarks => {
        ctx.save();
        ctx.lineWidth = 4;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.4)";
        
        HAND_CONNECTIONS.forEach(([i, j]) => {
          ctx.beginPath();
          ctx.moveTo(canvas.width - (landmarks[i].x * canvas.width), landmarks[i].y * canvas.height);
          ctx.lineTo(canvas.width - (landmarks[j].x * canvas.width), landmarks[j].y * canvas.height);
          ctx.stroke();
        });
        ctx.restore();

        landmarks.forEach(p => {
          ctx.fillStyle = color;
          ctx.strokeStyle = "#000000";
          ctx.lineWidth = 2;
          const lx = canvas.width - (p.x * canvas.width);
          const ly = p.y * canvas.height;
          ctx.fillRect(lx - 4, ly - 4, 8, 8);
          ctx.strokeRect(lx - 4, ly - 4, 8, 8);
        });
      });

      const currentState = stateRef.current;

      if (currentState === "FRAMING") {
        let isLeftPinching = false;
        let isRightPinching = false;
        let boxX = 0, boxY = 0, boxW = 0, boxH = 0;

        if (hands.length === 2) {
          let leftHand = hands[0];
          let rightHand = hands[1];
          if (leftHand[0].x > rightHand[0].x) [leftHand, rightHand] = [rightHand, leftHand];

          const lThumb = { x: (1 - leftHand[4].x) * canvas.width, y: leftHand[4].y * canvas.height };
          const lIndex = { x: (1 - leftHand[8].x) * canvas.width, y: leftHand[8].y * canvas.height };
          const rThumb = { x: (1 - rightHand[4].x) * canvas.width, y: rightHand[4].y * canvas.height };
          const rIndex = { x: (1 - rightHand[8].x) * canvas.width, y: rightHand[8].y * canvas.height };

          isLeftPinching = getDistance(lThumb, lIndex) < 30;
          isRightPinching = getDistance(rThumb, rIndex) < 30;

          boxX = Math.min(lIndex.x, rIndex.x);
          boxY = Math.min(lIndex.y, rIndex.y);
          boxW = Math.max(lIndex.x, rIndex.x) - boxX;
          boxH = Math.max(lIndex.y, rIndex.y) - boxY;

          ctx.strokeStyle = color;
          ctx.lineWidth = isLeftPinching && isRightPinching ? 6 : 2;
          ctx.strokeRect(boxX, boxY, boxW, boxH);
        }

        const mStart = config.mouseState.frameStart;
        const mEnd = config.mouseState.frameEnd;
        const mPos = config.mouseState.pos;
        const isMyHalf = (x) => playerNum === 1 ? x < canvas.width / 2 : x >= canvas.width / 2;

        if (config.mouseState.isDown && mStart && isMyHalf(mStart.x)) {
          const bx = Math.min(mStart.x, mPos.x);
          const by = Math.min(mStart.y, mPos.y);
          const bw = Math.abs(mPos.x - mStart.x);
          const bh = Math.abs(mPos.y - mStart.y);
          ctx.strokeStyle = color;
          ctx.lineWidth = 2;
          ctx.strokeRect(bx, by, bw, bh);
        } else if (mEnd && mStart && isMyHalf(mStart.x)) {
          boxX = Math.min(mStart.x, mEnd.x);
          boxY = Math.min(mStart.y, mEnd.y);
          boxW = Math.abs(mEnd.x - mStart.x);
          boxH = Math.abs(mEnd.y - mStart.y);
          
          if (boxW > 50 && boxH > 50) {
            isLeftPinching = true;
            isRightPinching = true;
          }
          config.mouseState.consumeFrame();
        }

        if (isLeftPinching && isRightPinching && boxW > 50 && boxH > 50) {
          const pCanvas = document.createElement("canvas");
          pCanvas.width = boxW;
          pCanvas.height = boxH;
          const pCtx = pCanvas.getContext("2d");
          
          const srcX = video.videoWidth - (boxX + boxW);
          const srcY = boxY;
          
          pCtx.scale(-1, 1);
          pCtx.translate(-boxW, 0);
          pCtx.drawImage(video, srcX, srcY, boxW, boxH, 0, 0, boxW, boxH);
          
          const COLS = 3, ROWS = 3;
          const pieceW = boxW / COLS;
          const pieceH = boxH / ROWS;
          let newPieces = [];

          const halfW = canvas.width / 2;
          const targetBoxW = halfW * 0.6;
          const targetBoxH = targetBoxW * (boxH / boxW);
          const startX = config.xOffset + (halfW - targetBoxW) / 2;
          const startY = (canvas.height - targetBoxH) / 2;

          for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
              const slice = document.createElement("canvas");
              slice.width = pieceW;
              slice.height = pieceH;
              const sCtx = slice.getContext("2d");
              
              sCtx.drawImage(
                pCanvas, 
                c * pieceW, r * pieceH, pieceW, pieceH, 
                0, 0, pieceW, pieceH
              );
              
              const img = new Image();
              img.src = slice.toDataURL();
              
              newPieces.push({
                id: `${r}-${c}`,
                img,
                w: targetBoxW / COLS,
                h: targetBoxH / ROWS,
                x: config.xOffset + Math.random() * (halfW - targetBoxW / COLS),
                y: Math.random() * (canvas.height - targetBoxH / ROWS),
                targetX: startX + c * (targetBoxW / COLS),
                targetY: startY + r * (targetBoxH / ROWS)
              });
            }
          }
          piecesRef.current = newPieces;
          startTimeRef.current = Date.now();
          stateRef.current = "PLAYING";
          setState("PLAYING");
        }
      }

      if (currentState === "PLAYING") {
        let isPinching = false;
        let handCursor = { x: 0, y: 0 };
        let validTracking = false;
        let isMouseDrag = false;

        const isMyHalf = playerNum === 1 ? config.mouseState.pos.x < canvas.width / 2 : config.mouseState.pos.x >= canvas.width / 2;

        if (config.mouseState.isDown && (draggedRef.current?.isMouseDrag || (!draggedRef.current && isMyHalf))) {
          handCursor = { x: config.mouseState.pos.x, y: config.mouseState.pos.y };
          isPinching = true;
          validTracking = true;
          isMouseDrag = true;
        } else if (draggedRef.current?.isMouseDrag) {
          handCursor = { x: config.mouseState.pos.x, y: config.mouseState.pos.y };
          isPinching = false;
          validTracking = true;
          isMouseDrag = true;
        } else if (hands.length > 0) {
          validTracking = true;
          let domHand = hands[0];
          
          for (let h of hands) {
            const t = { x: (1 - h[4].x) * canvas.width, y: h[4].y * canvas.height };
            const i = { x: (1 - h[8].x) * canvas.width, y: h[8].y * canvas.height };
            const pinchThreshold = draggedRef.current ? 60 : 40;
            if (getDistance(t, i) < pinchThreshold) {
              domHand = h;
              isPinching = true;
              break;
            }
          }

          const thumb = { x: (1 - domHand[4].x) * canvas.width, y: domHand[4].y * canvas.height };
          const index = { x: (1 - domHand[8].x) * canvas.width, y: domHand[8].y * canvas.height };
          handCursor = { x: (thumb.x + index.x) / 2, y: (thumb.y + index.y) / 2 };
        }

        if (validTracking && !isMouseDrag) {
          ctx.fillStyle = isPinching ? "#fff" : color;
          ctx.beginPath();
          ctx.arc(handCursor.x, handCursor.y, 10, 0, 2 * Math.PI);
          ctx.fill();
        }

        let isReleasing = false;
        let isGrabbing = false;

        if (validTracking) {
          isReleasing = !isPinching && draggedRef.current;
          isGrabbing = isPinching && !draggedRef.current;
        }

        if (isGrabbing) {
          for (let i = piecesRef.current.length - 1; i >= 0; i--) {
            const p = piecesRef.current[i];
            const inSnap = p.x === p.targetX && p.y === p.targetY;
            if (!inSnap && handCursor.x > p.x && handCursor.x < p.x + p.w &&
                handCursor.y > p.y && handCursor.y < p.y + p.h) {
              playGestureSound();
              draggedRef.current = { piece: p, offsetX: p.x - handCursor.x, offsetY: p.y - handCursor.y, isMouseDrag };
              const [dragged] = piecesRef.current.splice(i, 1);
              piecesRef.current.push(dragged);
              break;
            }
          }
        } else if (draggedRef.current) {
          if (validTracking) {
            draggedRef.current.piece.x = handCursor.x + draggedRef.current.offsetX;
            draggedRef.current.piece.y = handCursor.y + draggedRef.current.offsetY;
          }

          if (isReleasing) {
            const p = draggedRef.current.piece;
            const dist = getDistance(p, { x: p.targetX, y: p.targetY });
            if (dist < 50) {
              const wasSnapped = p.x === p.targetX && p.y === p.targetY;
              p.x = p.targetX;
              p.y = p.targetY;
              if (!wasSnapped) playSnapSound();
            }
            draggedRef.current = null;
            
            const won = piecesRef.current.every(pc => pc.x === pc.targetX && pc.y === pc.targetY);
            if (won) {
              stateRef.current = "WON";
              setState("WON");
            }
          }
        }

        piecesRef.current.forEach(p => {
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

        piecesRef.current.forEach(p => {
          ctx.drawImage(p.img, p.x, p.y, p.w, p.h);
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

            ctx.strokeStyle = color; // Player color when snapped
            ctx.lineWidth = 2;
            ctx.strokeRect(p.x + 2, p.y + 2, p.w - 4, p.h - 4);
          }
        });
      }

      if (currentState === "WON") {
        piecesRef.current.forEach(p => {
          ctx.drawImage(p.img, p.targetX, p.targetY, p.w, p.h);
        });
        const puzzleW = piecesRef.current[0].w * 3;
        const puzzleH = piecesRef.current[0].h * 3;
        ctx.strokeStyle = color;
        ctx.lineWidth = 4;
        ctx.strokeRect(piecesRef.current[0].targetX, piecesRef.current[0].targetY, puzzleW, puzzleH);
      }
    }

    renderLoop();
    return () => { cancelAnimationFrame(animationFrameId); };
  }, [isCameraReady, isModelReady, landmarker]);

  const formatTime = (s) => `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;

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
          <canvas ref={canvasRef} width={1280} height={720} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: activeFilter }} />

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

          <div style={{ position: 'absolute', top: 40, left: 0, right: 0, zIndex: 10, pointerEvents: 'none', display: 'flex', justifyContent: 'space-between', padding: '0 10%' }}>
            {/* P1 State UI */}
            <div>
              {p1State === "FRAMING" && (
                <div className="retro-window">
                  <div className="retro-titlebar" style={{ backgroundColor: '#2e5b9f' }}>
                    <h3 className="retro-title-text" style={{ margin: 0 }}>P1.INFO</h3>
                  </div>
                  <div className="retro-panel" style={{ padding: '10px 20px', textAlign: 'center' }}>
                    <h3 style={{ color: 'var(--retro-text)', fontSize: 'var(--text-lg)', margin: 0, textTransform: 'uppercase' }}>RAISE HANDS & PINCH</h3>
                  </div>
                </div>
              )}
              {p1State === "PLAYING" && (
                <div className="retro-window">
                  <div className="retro-titlebar" style={{ backgroundColor: '#2e5b9f' }}>
                    <h3 className="retro-title-text" style={{ margin: 0 }}>P1.TIMER</h3>
                  </div>
                  <div className="retro-panel" style={{ padding: '10px 20px', textAlign: 'center' }}>
                    <h3 style={{ color: 'var(--retro-text)', fontSize: 'var(--text-xl)', margin: 0 }}>{formatTime(p1Timer)}</h3>
                  </div>
                </div>
              )}
            </div>

            {/* P2 State UI */}
            <div>
              {p2State === "FRAMING" && (
                <div className="retro-window">
                  <div className="retro-titlebar" style={{ backgroundColor: '#d93838' }}>
                    <h3 className="retro-title-text" style={{ margin: 0 }}>P2.INFO</h3>
                  </div>
                  <div className="retro-panel" style={{ padding: '10px 20px', textAlign: 'center' }}>
                    <h3 style={{ color: 'var(--retro-text)', fontSize: 'var(--text-lg)', margin: 0, textTransform: 'uppercase' }}>RAISE HANDS & PINCH</h3>
                  </div>
                </div>
              )}
              {p2State === "PLAYING" && (
                <div className="retro-window">
                  <div className="retro-titlebar" style={{ backgroundColor: '#d93838' }}>
                    <h3 className="retro-title-text" style={{ margin: 0 }}>P2.TIMER</h3>
                  </div>
                  <div className="retro-panel" style={{ padding: '10px 20px', textAlign: 'center' }}>
                    <h3 style={{ color: 'var(--retro-text)', fontSize: 'var(--text-xl)', margin: 0 }}>{formatTime(p2Timer)}</h3>
                  </div>
                </div>
              )}
            </div>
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

          {(p1State === "WON" || p2State === "WON") && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 20, backgroundColor: 'rgba(0,0,0,0.5)' }}>
              <div className="retro-window" style={{ width: '450px' }}>
                <div className="retro-titlebar">
                  <h3 className="retro-title-text">WARNING</h3>
                  <div className="retro-close-btn">X</div>
                </div>
                <div style={{ padding: '40px', display: 'flex', flexDirection: 'column', alignItems: 'center', background: 'var(--retro-window-bg)', textAlign: 'center' }}>
                  <h3 style={{ fontSize: 'var(--text-3xl)', marginBottom: '20px', color: p1State === "WON" ? 'var(--retro-cyan)' : 'var(--retro-pink)', textShadow: '2px 2px 0px #000' }}>
                    {p1State === "WON" ? "PLAYER 1 WINS!" : "PLAYER 2 WINS!"}
                  </h3>
                  <div className="retro-panel" style={{ marginBottom: '30px', width: '100%' }}>
                    <h4 style={{ margin: 0, color: 'var(--retro-text)' }}>
                      TIME: <span>{p1State === "WON" ? formatTime(p1Timer) : formatTime(p2Timer)}</span>
                    </h4>
                  </div>
                  <div style={{ display: 'flex', gap: '15px', width: '100%' }}>
                    <button className="retro-btn-grey" style={{ flex: 1 }} onClick={() => window.location.reload()}>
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
