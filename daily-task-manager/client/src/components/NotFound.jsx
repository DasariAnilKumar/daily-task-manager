import { Link } from 'react-router-dom';
import { Home, ArrowLeft } from 'lucide-react';
import { useEffect } from 'react';
import { startFaviconAnimation } from '../utils/animatedFavicon';

export default function NotFound() {
  useEffect(() => {
    // Start holographic favicon animation on mount
    const stopAnimation = startFaviconAnimation('holographic');
    return () => stopAnimation();
  }, []);

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center',
      alignItems: 'center',
      textAlign: 'center',
      background: 'radial-gradient(circle at 50% 50%, #0d0d0d 0%, #000000 100%)',
      color: '#ffffff',
      fontFamily: "'Inter', system-ui, sans-serif",
      padding: '24px',
      boxSizing: 'border-box',
      position: 'relative',
      overflow: 'hidden'
    }}>
      {/* Background Decorative Blur Orb */}
      <div style={{
        position: 'absolute',
        width: '400px',
        height: '400px',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        backgroundColor: 'rgba(192, 132, 252, 0.05)',
        filter: 'blur(100px)',
        borderRadius: '50%',
        pointerEvents: 'none',
        zIndex: 1
      }}></div>

      <div style={{ zIndex: 10, maxWidth: '480px' }}>
        {/* Large 404 Code */}
        <h1 style={{
          fontSize: '120px',
          fontWeight: 900,
          margin: '0 0 10px 0',
          background: 'linear-gradient(135deg, #ffffff 0%, #a5f3fc 35%, #c084fc 70%, #f472b6 100%)',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          letterSpacing: '-0.05em',
          lineHeight: 1
        }}>
          404
        </h1>

        {/* Message */}
        <h2 style={{
          fontSize: '22px',
          fontWeight: 700,
          margin: '0 0 16px 0',
          color: '#f3f4f6'
        }}>
          Lost in Space?
        </h2>
        
        <p style={{
          fontSize: '15px',
          color: '#9ca3af',
          lineHeight: 1.6,
          margin: '0 0 32px 0'
        }}>
          The page you are looking for might have been removed, had its name changed, or is temporarily unavailable.
        </p>

        {/* Action Button */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: '16px' }}>
          <Link to="/" style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '12px 24px',
            fontSize: '14px',
            fontWeight: 600,
            color: '#09090b',
            backgroundColor: '#ffffff',
            borderRadius: '8px',
            textDecoration: 'none',
            transition: 'background-color 0.2s, transform 0.1s'
          }}
          onMouseOver={(e) => {
            e.target.style.backgroundColor = '#e4e4e7';
            e.target.style.transform = 'translateY(-1px)';
          }}
          onMouseOut={(e) => {
            e.target.style.backgroundColor = '#ffffff';
            e.target.style.transform = 'translateY(0)';
          }}>
            <Home size={16} />
            Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
