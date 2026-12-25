import React, { useState, useLayoutEffect, useEffect, useCallback } from 'react';

const TOOLTIP_WIDTH = 420;
const TOOLTIP_ESTIMATED_HEIGHT = 220;
const SPOTLIGHT_PADDING = 8;

function measureTarget(selector) {
  if (!selector) return null;
  const el = document.querySelector(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { top: r.top, left: r.left, width: r.width, height: r.height };
}

function tooltipPosition(rect) {
  let top = rect.top + rect.height + 14;
  if (top + TOOLTIP_ESTIMATED_HEIGHT > window.innerHeight - 16) {
    top = Math.max(16, rect.top - TOOLTIP_ESTIMATED_HEIGHT - 14);
  }
  const left = Math.min(Math.max(16, rect.left), window.innerWidth - TOOLTIP_WIDTH - 16);
  return { top, left };
}

// Generic step-through tour used both for first-run onboarding and the
// post-update "what's new" tour. A step with a `target` selector spotlights
// the real element on screen (switching tabs first via onNavigate if it
// names a different `feature`) instead of just describing it in text; a
// step with no target falls back to a plain centered card — used for things
// like the contact-reveal button, which doesn't exist until a real search
// has run.
export default function TourGuide({ heading, steps, activeFeature, onNavigate, onFinish }) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState(null);
  const step = steps[index];
  const isLast = index === steps.length - 1;

  useEffect(() => {
    if (step.feature && onNavigate && step.feature !== activeFeature) {
      onNavigate(step.feature);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  useLayoutEffect(() => {
    // Polls every frame rather than measuring once (+resize listener)
    // because all sorts of things can shift the target's position while a
    // step is showing — branding loading in, another modal (e.g. Settings,
    // which auto-opens when no API key is set yet) opening or closing,
    // scrolling — and a plain 'resize' listener only fires for actual
    // viewport changes, not content-driven reflows like those. Cheap: one
    // getBoundingClientRect per frame, and state only updates (so the DOM
    // and its CSS transition only fire) when the measurement actually
    // changes.
    let frameId;
    let lastKey = '';
    const tick = () => {
      const measured = measureTarget(step.target);
      const key = measured ? `${measured.top},${measured.left},${measured.width},${measured.height}` : '';
      if (key !== lastKey) {
        lastKey = key;
        setRect(measured);
      }
      frameId = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frameId);
  }, [index, activeFeature, step.target]);

  const goTo = useCallback((i) => setIndex(Math.max(0, Math.min(steps.length - 1, i))), [steps.length]);

  const content = (
    <>
      <div className="tour-eyebrow">{heading}</div>
      <h2>{step.title}</h2>
      <p className="modal-copy">{step.body}</p>

      <div className="tour-dots">
        {steps.map((_, i) => (
          <button
            key={i}
            type="button"
            className={`tour-dot${i === index ? ' tour-dot-active' : ''}`}
            onClick={() => goTo(i)}
            aria-label={`Go to step ${i + 1}`}
          />
        ))}
      </div>

      <div className="modal-actions tour-actions">
        <button className="btn btn-ghost btn-small" onClick={onFinish}>
          Skip
        </button>
        <div className="tour-actions-right">
          <button className="btn btn-ghost btn-small" onClick={() => goTo(index - 1)} disabled={index === 0}>
            Back
          </button>
          <button className="btn btn-primary btn-small" onClick={() => (isLast ? onFinish() : goTo(index + 1))}>
            {isLast ? 'Got it' : 'Next'}
          </button>
        </div>
      </div>
    </>
  );

  if (!rect) {
    return (
      <div className="modal-backdrop">
        <div className="modal tour-modal">{content}</div>
      </div>
    );
  }

  const pos = tooltipPosition(rect);

  return (
    <>
      <div
        className="tour-spotlight-box"
        style={{
          top: rect.top - SPOTLIGHT_PADDING,
          left: rect.left - SPOTLIGHT_PADDING,
          width: rect.width + SPOTLIGHT_PADDING * 2,
          height: rect.height + SPOTLIGHT_PADDING * 2,
        }}
      />
      <div className="modal tour-modal tour-tooltip" style={{ top: pos.top, left: pos.left }}>
        {content}
      </div>
    </>
  );
}
