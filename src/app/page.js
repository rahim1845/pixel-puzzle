"use client";
import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { playClickSound } from "@/lib/audio";

const SpaceBackground = () => {
  const canvasRef = useRef(null);
  
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    let animationFrameId;
    
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', resize);
    resize();

    // Generate small particles
    const particles = Array.from({ length: 150 }).map(() => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      size: Math.random() * 1.5 + 0.5, // Kept small as requested!
      speed: Math.random() * 0.5 + 0.1,
      opacity: Math.random() * 0.8 + 0.2
    }));

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#050505'; // Space void black
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      particles.forEach(p => {
        p.y += p.speed;
        if (p.y > canvas.height) {
          p.y = 0;
          p.x = Math.random() * canvas.width;
        }
        ctx.fillStyle = `rgba(57, 255, 20, ${p.opacity * 0.3})`; // Subtle green tint to match neon
        ctx.fillRect(p.x, p.y, p.size, p.size); 
        ctx.fillStyle = `rgba(255, 255, 255, ${p.opacity})`; 
        ctx.fillRect(p.x, p.y, p.size * 0.8, p.size * 0.8);
      });

      animationFrameId = requestAnimationFrame(render);
    };
    render();

    return () => {
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  return <canvas ref={canvasRef} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', zIndex: 0 }} />;
};

export default function Home() {
  const [mode, setMode] = useState("single");
  const router = useRouter();

  const handleStart = () => {
    playClickSound();
    if (mode === "single") router.push("/play/single");
    else router.push("/play/multi");
  };

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden' }}>
      <SpaceBackground />
      <main style={{ 
        position: 'relative', zIndex: 1,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', 
        height: '100%', background: 'transparent'
      }}>
      
      <div style={{ position: 'relative', width: '650px', marginTop: '30px' }}>
        
        {/* Main Menu Label */}
        <div style={{ position: 'absolute', top: '-30px', left: '0', fontSize: 'var(--text-base)', color: 'var(--retro-text)' }}>
          Main Menu & Mode Selection
        </div>

          {/* Outer Window Container */}
        <div style={{ 
          border: '8px solid var(--retro-blue)', 
          borderRadius: '16px', 
          background: 'var(--retro-bg)',
          position: 'relative',
          padding: '30px 20px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '25px'
        }}>
          
          {/* TITLE SCREEN Tab */}
          <div style={{ 
            position: 'absolute', 
            top: '-8px', 
            left: '-8px', 
            background: 'var(--retro-blue)', 
            color: '#000', 
            padding: '5px 20px',
            borderTopLeftRadius: '10px',
            borderBottomRightRadius: '10px',
            fontSize: 'var(--text-base)',
            fontWeight: 'bold'
          }}>
            TITLE SCREEN
          </div>

          {/* Title Text */}
          <div style={{ textAlign: 'center', marginTop: '20px' }}>
            <h1 style={{ 
              fontSize: 'var(--text-3xl)', 
              color: 'var(--retro-blue)', 
              margin: 0, 
              WebkitTextStroke: '2px var(--retro-border)',
              textShadow: '0px 4px 0px rgba(0,0,0,0.5)',
              lineHeight: 1
            }}>PIXEL</h1>
            <h1 style={{ 
              fontSize: 'var(--text-3xl)', 
              color: 'var(--retro-pink)', 
              margin: 0, 
              WebkitTextStroke: '2px var(--retro-border)',
              textShadow: '0px 4px 0px rgba(0,0,0,0.5)',
              lineHeight: 1
            }}>PUZZLE</h1>
          </div>

          {/* Mode Selection Cards */}
          <div style={{ display: 'flex', gap: '20px', width: '100%', marginTop: '10px' }}>
            
            {/* Single Player Card */}
            <div 
              style={{ 
                flex: 1, 
                backgroundColor: 'var(--retro-window-bg)',
                border: `6px solid ${mode === 'single' ? 'var(--retro-cyan)' : 'var(--retro-grey)'}`,
                borderRadius: '12px',
                padding: '15px 10px',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                boxShadow: mode === 'single' ? '0 0 15px var(--retro-cyan), inset 0 0 10px var(--retro-cyan)' : 'none',
                opacity: mode === 'single' ? 1 : 0.8,
                transition: 'all 0.2s'
              }}
              onClick={() => { setMode("single"); playClickSound(); }}
            >
              <h3 style={{ fontSize: 'var(--text-lg)', whiteSpace: 'nowrap', margin: '0 0 10px 0', color: 'var(--retro-text)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                🕹️ SINGLE PLAYER
              </h3>
              <p style={{ fontSize: 'var(--text-base)', color: 'var(--retro-text)', margin: 0, lineHeight: 1.4 }}>
                Play for yourself!<br/>Complete your face puzzles as quickly as possible.
              </p>
            </div>

            {/* Multiplayer Card */}
            <div 
              style={{ 
                flex: 1, 
                backgroundColor: 'var(--retro-window-bg)',
                border: `6px solid ${mode === 'multi' ? 'var(--retro-pink)' : 'var(--retro-grey)'}`,
                borderRadius: '12px',
                padding: '15px 10px',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                boxShadow: mode === 'multi' ? '0 0 15px var(--retro-pink), inset 0 0 10px var(--retro-pink)' : 'none',
                opacity: mode === 'multi' ? 1 : 0.8,
                transition: 'all 0.2s'
              }}
              onClick={() => { setMode("multi"); playClickSound(); }}
            >
              <h3 style={{ fontSize: 'var(--text-lg)', whiteSpace: 'nowrap', margin: '0 0 10px 0', color: 'var(--retro-text)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                🕹️ MULTIPLAYER
              </h3>
              <p style={{ fontSize: 'var(--text-base)', color: 'var(--retro-text)', margin: 0, lineHeight: 1.4 }}>
                Both are more fun!<br/>Whoever finishes the fastest, he wins.
              </p>
            </div>

          </div>

          {/* Rules Text */}
          <div style={{ textAlign: 'center', marginTop: '10px' }}>
            <h3 style={{ fontSize: 'var(--text-xl)', color: 'var(--retro-text)', margin: '0 0 5px 0' }}>RULES:</h3>
            <p style={{ fontSize: 'var(--text-base)', color: 'var(--retro-text)', margin: 0 }}>
              Use your hands to screenshot your face.<br/>
              Then put together a puzzle with the snap of your fingers!
            </p>
          </div>

          {/* Start Button */}
          <button className="retro-btn-start" onClick={handleStart} style={{ marginTop: '20px' }}>
            START
          </button>

        </div>
      </div>

    </main>
  </div>
);
}
