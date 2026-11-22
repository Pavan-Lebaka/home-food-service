import React, { useState, useRef, useEffect } from 'react';
import vegPicklesImg from '../assets/veg_pickles_jaadi.jpg';
import chekkaluImg from '../assets/chekkalu_karapusa.jpg';
import arisaluImg from '../assets/arisalu_traditional.jpg';
import kitchenImg from '../assets/kitchen_story.jpg';

const SHOWCASE_SLIDES = [
  {
    id: 0,
    title: 'Heritage Diviseema Kitchen',
    subtitle: 'Woodfire cooking, clay pot fermentation & heirloom brass vessels',
    videoUrl: '/videos/hero-kitchen.mp4',
    posterUrl: kitchenImg,
    badge: 'Heritage Recipe • Est. 1994',
    highlights: ['Clay Pot Fermented', 'Diviseema Tradition', 'Pure Woodfire Flavor']
  },
  {
    id: 1,
    title: 'Andhra Avakaya & Gongura Jaadi',
    subtitle: 'Sun-dried Guntur chillies steeped in cold-pressed mustard & gingelly oil',
    videoUrl: '/videos/hero-pickles.mp4',
    posterUrl: vegPicklesImg,
    badge: 'Ceramic Jaadi Matured',
    highlights: ['Cold-Pressed Mustard Oil', 'Guntur Teja Chillies', 'No Artificial Colors']
  },
  {
    id: 2,
    title: 'Crispy Pappu Chekkalu & Murukku',
    subtitle: 'Golden, crispy, freshly pressed savouries fried in clean wood-pressed groundnut oil',
    videoUrl: '/videos/hero-snacks.mp4',
    posterUrl: chekkaluImg,
    badge: 'Freshly Hand-Pressed Daily',
    highlights: ['Wood-Pressed Groundnut Oil', 'Bengal Gram Crunch', '0 Trans Fats']
  },
  {
    id: 3,
    title: 'Pure Buffalo Desi Ghee Ariselu',
    subtitle: 'Melt-in-mouth Bellam Ariselu & Sunnundalu prepared with organic jaggery & pure desi ghee',
    videoUrl: '/videos/hero-sweets.mp4',
    posterUrl: arisaluImg,
    badge: '100% Pure Desi Buffalo Ghee',
    highlights: ['Pure Organic Bellam', 'Rich Desi Ghee Aroma', 'White Sesame Topping']
  }
];

export default function HeroMediaShowcase({ currentSlide = 0, className = '' }) {
  const [videoError, setVideoError] = useState({});
  const videoRefs = useRef([]);

  const activeData = SHOWCASE_SLIDES[currentSlide] || SHOWCASE_SLIDES[0];

  // Try playing active video when slide changes
  useEffect(() => {
    const activeVid = videoRefs.current[currentSlide];
    if (activeVid && !videoError[currentSlide]) {
      activeVid.currentTime = 0;
      const playPromise = activeVid.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {
          // Auto-play was prevented or video file not found; fallback to image
        });
      }
    }
  }, [currentSlide, videoError]);

  const handleVideoError = (idx) => {
    setVideoError(prev => ({ ...prev, [idx]: true }));
  };

  return (
    <div className={`hero-media-showcase-container ${className}`}>
      {SHOWCASE_SLIDES.map((slide, idx) => {
        const isActive = idx === currentSlide;
        const hasVideo = !videoError[idx] && slide.videoUrl;

        return (
          <div
            key={slide.id}
            className={`showcase-slide-layer ${isActive ? 'is-active' : ''}`}
            aria-hidden={!isActive}
          >
            {/* Cinematic Background Frame */}
            <div className="showcase-frame-card">
              {/* Animated Video (if user provided MP4) */}
              {hasVideo ? (
                <video
                  ref={el => (videoRefs.current[idx] = el)}
                  src={slide.videoUrl}
                  poster={slide.posterUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload="metadata"
                  onError={() => handleVideoError(idx)}
                  className="showcase-video-element"
                />
              ) : null}

              {/* High-Resolution Traditional Culinary Poster with Smooth Cinematic Motion */}
              <div
                className={`showcase-poster-layer ${!hasVideo ? 'show-poster' : ''}`}
                style={{ backgroundImage: `url(${slide.posterUrl})` }}
              >
                {/* Floating cinematic light & vignette effect */}
                <div className="showcase-vignette-overlay" />
                <div className="showcase-light-sweep" />
              </div>

              {/* Real Heritage Culinary Badges on the Card */}
              <div className="showcase-floating-hud">
                <div className="showcase-heritage-tag">
                  <span className="hud-sparkle-dot" />
                  <span>{slide.badge}</span>
                </div>

                <div className="showcase-hud-caption">
                  <h3 className="hud-title">{slide.title}</h3>
                  <div className="hud-highlights-row">
                    {slide.highlights.map(tag => (
                      <span key={tag} className="hud-highlight-chip">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Authentic Corner Stamp */}
              <div className="showcase-stamp-badge">
                <span className="stamp-tradition-text">TRADITIONAL</span>
                <span className="stamp-sub-text">ANDHRA</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

