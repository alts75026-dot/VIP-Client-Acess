import React, { useEffect, useState } from 'react';

interface Particle {
  id: number;
  left: string;
  dx: string;
  duration: string;
  delay: string;
}

export const Background: React.FC = () => {
  const [particles, setParticles] = useState<Particle[]>([]);

  useEffect(() => {
    const newParticles: Particle[] = Array.from({ length: 25 }).map((_, i) => ({
      id: i,
      left: `${Math.random() * 100}%`,
      dx: `${(Math.random() - 0.5) * 200}px`,
      duration: `${6 + Math.random() * 10}s`,
      delay: `${Math.random() * 10}s`,
    }));
    setParticles(newParticles);
  }, []);

  return (
    <>
      <div className="bg-layer"></div>
      <div className="grid-overlay"></div>
      <div className="orb orb-1"></div>
      <div className="orb orb-2"></div>
      <div className="orb orb-3"></div>
      <div className="particles">
        {particles.map((p) => (
          <div
            key={p.id}
            className="particle"
            style={{
              left: p.left,
              animationDuration: p.duration,
              animationDelay: p.delay,
              opacity: 0,
              // @ts-ignore
              '--dx': p.dx,
            }}
          />
        ))}
      </div>
    </>
  );
};
