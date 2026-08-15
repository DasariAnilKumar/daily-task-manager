export function startFaviconAnimation(theme = 'holographic') {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  
  let frame = 0;
  const totalFrames = 40; // ~0.66 seconds of drawing animation at 60fps
  let animationFrameId;

  function draw() {
    ctx.clearRect(0, 0, 32, 32);

    // 1. Draw rounded checkbox background
    ctx.fillStyle = '#0c0c0d';
    const rx = 4, ry = 4, rw = 24, rh = 24, radius = 5;
    ctx.beginPath();
    ctx.moveTo(rx + radius, ry);
    ctx.lineTo(rx + rw - radius, ry);
    ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + radius);
    ctx.lineTo(rx + rw, ry + rh - radius);
    ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - radius, ry + rh);
    ctx.lineTo(rx + radius, ry + rh);
    ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - radius);
    ctx.lineTo(rx, ry + radius);
    ctx.quadraticCurveTo(rx, ry, rx + radius, ry);
    ctx.closePath();
    ctx.fill();

    // 2. Draw border
    ctx.lineWidth = 2;
    if (theme === 'holographic') {
      const grad = ctx.createLinearGradient(4, 4, 28, 28);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.5, '#a1a1aa');
      grad.addColorStop(1, '#3f3f46');
      ctx.strokeStyle = grad;
    } else {
      const grad = ctx.createLinearGradient(4, 4, 28, 28);
      grad.addColorStop(0, '#38bdf8');
      grad.addColorStop(0.5, '#0284c7');
      grad.addColorStop(1, '#0f172a');
      ctx.strokeStyle = grad;
    }
    ctx.stroke();

    // 3. Draw checkbox checkmark animation
    const progress = Math.min(frame / totalFrames, 1);
    
    // Checkmark coordinates: (9, 15) -> (13, 19) -> (22, 10)
    ctx.beginPath();
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Gradients for checkmark
    let checkStroke;
    if (theme === 'holographic') {
      checkStroke = ctx.createLinearGradient(9, 10, 22, 19);
      checkStroke.addColorStop(0, '#a5f3fc');
      checkStroke.addColorStop(0.5, '#c084fc');
      checkStroke.addColorStop(1, '#f472b6');
    } else {
      checkStroke = ctx.createLinearGradient(9, 10, 22, 19);
      checkStroke.addColorStop(0, '#e0f2fe');
      checkStroke.addColorStop(0.5, '#38bdf8');
      checkStroke.addColorStop(1, '#0ea5e9');
    }
    ctx.strokeStyle = checkStroke;

    if (progress > 0) {
      ctx.moveTo(9, 15);
      
      if (progress <= 0.3) {
        // Draw segment 1 progress
        const t = progress / 0.3;
        const x = 9 + (13 - 9) * t;
        const y = 15 + (19 - 15) * t;
        ctx.lineTo(x, y);
      } else {
        // Draw segment 1 complete
        ctx.lineTo(13, 19);
        
        // Draw segment 2 progress
        const t = (progress - 0.3) / 0.7;
        const x = 13 + (22 - 13) * t;
        const y = 19 + (10 - 19) * t;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Force browser redraw by replacing the link element in document head
    const newLink = document.createElement('link');
    newLink.rel = 'icon';
    newLink.type = 'image/png';
    newLink.href = canvas.toDataURL('image/png');
    
    const oldLink = document.querySelector("link[rel~='icon']");
    if (oldLink) {
      document.head.removeChild(oldLink);
    }
    document.head.appendChild(newLink);

    const cycleFrames = totalFrames + 120; // 40 frames drawing + 120 frames pause (~2 seconds)
    frame = (frame + 1) % cycleFrames;
    animationFrameId = requestAnimationFrame(draw);
  }

  draw();

  return () => {
    cancelAnimationFrame(animationFrameId);
    
    // Restore default favicon file on cleanup
    const defaultLink = document.createElement('link');
    defaultLink.rel = 'icon';
    defaultLink.type = 'image/svg+xml';
    defaultLink.href = '/favicon.svg';
    
    const currentLink = document.querySelector("link[rel~='icon']");
    if (currentLink) {
      document.head.removeChild(currentLink);
    }
    document.head.appendChild(defaultLink);
  };
}
