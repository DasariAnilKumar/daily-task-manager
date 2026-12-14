import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { CheckSquare, ArrowRight, Sparkles } from 'lucide-react';
import { startFaviconAnimation } from '../utils/animatedFavicon';

const words = ['productivity', 'ambitions', 'workflows', 'routines'];

export default function LandingAlternate() {
  const [wordIndex, setWordIndex] = useState(0);
  const [animationClass, setAnimationClass] = useState('word-slide-in');

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let timer;
    // Start canvas-based animated favicon (sky blue theme)
    const stopAnimation = startFaviconAnimation('skyblue');

    const interval = setInterval(() => {
      setAnimationClass('word-slide-out');
      timer = setTimeout(() => {
        setWordIndex((prev) => (prev + 1) % words.length);
        setAnimationClass('word-slide-in');
      }, 450); // match animation duration
    }, 3200);

    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      stopAnimation();
    };
  }, []);

  return (
    <div className="landing-alt-container">
      {/* Dynamic CSS Styling & Keyframes */}
      <style dangerouslySetInnerHTML={{__html: `
        .landing-alt-container {
          min-height: 100vh;
          overflow-x: hidden;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          position: relative;
          background: radial-gradient(circle at 50% 30%, #012130 0%, #000000 70%);
          color: #f9fafb;
          font-family: 'Inter', system-ui, -apple-system, sans-serif;
        }
        @keyframes fadeUp {
          from { opacity: 0; transform: translateY(24px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes floatMockup {
          0% { transform: translateY(0px) rotateX(1deg); }
          100% { transform: translateY(-10px) rotateX(1deg); }
        }
        @keyframes glowPulse {
          0% { opacity: 0.15; transform: scale(1); }
          100% { opacity: 0.25; transform: scale(1.05); }
        }
        @keyframes slideWordIn {
          from { transform: translateY(12px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
        @keyframes slideWordOut {
          from { transform: translateY(0); opacity: 1; }
          to { transform: translateY(-12px); opacity: 0; }
        }
        .animate-fade-up {
          animation: fadeUp 1s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .anim-delay-1 { animation-delay: 0.1s; opacity: 0; }
        .anim-delay-2 { animation-delay: 0.2s; opacity: 0; }
        .anim-delay-3 { animation-delay: 0.3s; opacity: 0; }
        .anim-delay-4 { animation-delay: 0.4s; opacity: 0; }
        
        .word-slide-in {
          display: inline-block;
          animation: slideWordIn 0.45s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .word-slide-out {
          display: inline-block;
          animation: slideWordOut 0.45s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .alt-glow {
          animation: glowPulse 5s ease-in-out infinite alternate;
        }
        .alt-mockup-float {
          animation: floatMockup 4s ease-in-out infinite alternate;
        }

        /* Layout styles */
        .alt-nav {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 24px 48px;
          border-bottom: none;
          background-color: transparent;
          backdrop-filter: none;
          z-index: 10;
        }
        .alt-hero {
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          padding: 80px 24px 100px 24px;
          max-width: 1000px;
          margin: 0 auto;
          flex: 1;
          z-index: 5;
        }
        .alt-title {
          font-size: 56px;
          font-weight: 800;
          line-height: 1.15;
          letter-spacing: -0.04em;
          margin: 0 0 20px 0;
          color: #ffffff;
        }
        .alt-subtitle {
          font-size: 18px;
          color: #9ca3af;
          line-height: 1.6;
          max-width: 640px;
          margin: 0 0 36px 0;
          letter-spacing: -0.01em;
        }
        .alt-btn-group {
          display: flex;
          gap: 16px;
          margin-bottom: 64px;
        }
        .alt-btn-primary {
          padding: 14px 32px;
          font-size: 15px;
          font-weight: 600;
          border-radius: 8px;
          background-color: #0ea5e9;
          color: #030712;
          text-decoration: none;
          display: flex;
          align-items: center;
          gap: 8px;
          transition: background-color 0.2s, transform 0.1s;
        }
        .alt-btn-primary:hover {
          background-color: #0284c7;
        }
        .alt-btn-secondary {
          padding: 14px 32px;
          font-size: 15px;
          font-weight: 500;
          border-radius: 8px;
          background-color: rgba(255, 255, 255, 0.05);
          color: #ffffff;
          border: 1px solid rgba(255, 255, 255, 0.1);
          text-decoration: none;
          transition: background-color 0.2s, border-color 0.2s;
        }
        .alt-btn-secondary:hover {
          background-color: rgba(255, 255, 255, 0.08);
          border-color: rgba(255, 255, 255, 0.2);
        }

        /* Mockup Board */
        .alt-mockup-wrapper {
          width: 100%;
          max-width: 820px;
          perspective: 1000px;
        }
        .alt-mockup-card {
          background-color: rgba(255, 255, 255, 0.01);
          border: 1px solid rgba(14, 165, 233, 0.18);
          border-radius: 16px;
          padding: 20px;
          box-shadow: 0 20px 50px rgba(0, 0, 0, 0.6), 0 0 40px rgba(14, 165, 233, 0.03);
          backdrop-filter: blur(24px);
          transform: rotateX(2deg);
          display: flex;
          flex-direction: column;
          gap: 16px;
          text-align: left;
        }

        @media (max-width: 768px) {
          .alt-nav {
            padding: 16px 24px;
          }
          .alt-hero {
            padding: 60px 16px 80px 16px;
          }
          .alt-title {
            font-size: 40px;
          }
          .alt-subtitle {
            font-size: 16px;
          }
          .alt-btn-group {
            flex-direction: column;
            width: 100%;
            gap: 12px;
          }
          .alt-btn-primary, .alt-btn-secondary {
            justify-content: center;
            width: 100%;
          }
        }
      `}} />

      {/* Background Glowing Orb (Sky Blue Glow) */}
      <div className="alt-glow" style={{
        position: 'absolute',
        width: '500px',
        height: '500px',
        top: '10%',
        left: '50%',
        transform: 'translateX(-50%)',
        backgroundColor: 'rgba(14, 165, 233, 0.05)',
        filter: 'blur(120px)',
        zIndex: 1,
        borderRadius: '50%',
        pointerEvents: 'none'
      }}></div>

      {/* Navigation */}
      <header className="alt-nav">
        <Link to="/" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <CheckSquare size={26} color="#0ea5e9" />
          <span style={{ fontSize: '20px', fontWeight: 800, letterSpacing: '-0.5px', color: '#ffffff' }}>MissionChecked</span>
        </Link>
        <Link to="/login" style={{
          padding: '8px 18px',
          fontSize: '13px',
          fontWeight: 500,
          borderRadius: '6px',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          backgroundColor: 'transparent',
          color: '#ffffff',
          textDecoration: 'none',
          transition: 'background-color 0.2s'
        }}
        onMouseOver={(e) => e.target.style.backgroundColor = 'rgba(255, 255, 255, 0.05)'}
        onMouseOut={(e) => e.target.style.backgroundColor = 'transparent'}>
          Sign In
        </Link>
      </header>

      {/* Main Hero Section */}
      <main className="alt-hero">
        
        {/* Sleek static Sky Blue Badge */}
        <div className="animate-fade-up" style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          padding: '6px 14px',
          backgroundColor: 'rgba(14, 165, 233, 0.08)',
          border: '1px solid rgba(14, 165, 233, 0.18)',
          borderRadius: '20px',
          fontSize: '12px',
          fontWeight: 600,
          color: '#38bdf8',
          marginBottom: '28px'
        }}>
          <Sparkles size={14} color="#38bdf8" />
          MissionChecked 2.0 Alternate Experience
        </div>

        {/* Dynamic Bold Typography */}
        <h1 className="alt-title animate-fade-up anim-delay-1">
          Take control of your day.<br />
          Streamline your {' '}
          <span style={{ color: '#0ea5e9' }} className={animationClass}>
            {words[wordIndex]}.
          </span>
        </h1>

        {/* Focused Subtitle */}
        <p className="alt-subtitle animate-fade-up anim-delay-2">
          An AI-powered daily task planner featuring glassmorphic Kanban columns, smart effort estimators, subtask checklists, and automated summary digests.
        </p>

        {/* Centered CTA Buttons */}
        <div className="alt-btn-group animate-fade-up anim-delay-3">
          <Link to="/register" className="alt-btn-primary">
            Get Started Free <ArrowRight size={18} />
          </Link>
          <Link to="/login" className="alt-btn-secondary">
            Live Preview
          </Link>
        </div>

        {/* Central Mockup View */}
        <div className="alt-mockup-wrapper animate-fade-up anim-delay-4 alt-mockup-float">
          <div className="alt-mockup-card">
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255, 255, 255, 0.05)', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span className="status-dot" style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#0ea5e9' }}></span>
                <span style={{ fontSize: '13px', fontWeight: 700, color: '#e5e7eb' }}>In Progress Tasks</span>
              </div>
              <Sparkles size={15} color="#0ea5e9" />
            </div>

            {/* Task Card Sample 1 */}
            <div style={{ padding: '14px', backgroundColor: 'rgba(255,255,255,0.01)', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.03)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: '6px' }}>
                <div style={{ fontSize: '14px', fontWeight: 600, color: '#ffffff' }}>Design System Overhaul</div>
                <span style={{ padding: '2px 6px', borderRadius: '4px', fontSize: '9px', fontWeight: 600, backgroundColor: 'rgba(14, 165, 233, 0.1)', color: '#38bdf8', border: '1px solid rgba(14, 165, 233, 0.2)' }}>
                  ⏱ Medium size
                </span>
              </div>
              <div style={{ fontSize: '12px', color: '#9ca3af', marginBottom: '10px' }}>Migrate all legacy color definitions to new tokens</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', backgroundColor: 'rgba(0,0,0,0.2)', padding: '8px', borderRadius: '6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px', color: '#e5e7eb' }}>
                  <input type="checkbox" defaultChecked disabled style={{ accentColor: '#0ea5e9' }} />
                  <span style={{ textDecoration: 'line-through', color: '#6b7280' }}>Audit button components</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px', color: '#e5e7eb' }}>
                  <input type="checkbox" disabled />
                  <span>Update layout variables</span>
                </div>
              </div>
            </div>

            {/* Task Card Sample 2 */}
            <div style={{ padding: '14px', backgroundColor: 'rgba(255,255,255,0.01)', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.03)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: '6px' }}>
                <div style={{ fontSize: '14px', fontWeight: 600, color: '#ffffff' }}>Groq AI Assistant Test</div>
                <span style={{ padding: '2px 6px', borderRadius: '4px', fontSize: '9px', fontWeight: 600, backgroundColor: 'rgba(245, 158, 11, 0.1)', color: '#fbbf24', border: '1px solid rgba(245, 158, 11, 0.2)' }}>
                  🔥 High priority
                </span>
              </div>
              <div style={{ fontSize: '12px', color: '#9ca3af' }}>Validate LLM model performance limits and token usage</div>
            </div>

          </div>
        </div>

      </main>
    </div>
  );
}
