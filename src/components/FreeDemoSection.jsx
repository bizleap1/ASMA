import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { supabase } from '../supabaseClient';
import { toast } from '../utils/notification';
import { FREE_DEMO_VIDEOS, FREE_DEMO_PDF } from '../data/demoVideos';

const UNLOCK_STORAGE_KEY = 'asma_free_demo_unlocked';
const RATE_LIMIT_KEY = 'asma_free_demo_rate';
const WHATSAPP_NUMBER = '919156953895';

const validateName = (value) => {
  const cleaned = value.trim();
  if (cleaned.length < 2) return 'Please enter your full name (at least 2 characters).';
  if (cleaned.length > 80) return 'Full name must be under 80 characters.';
  if (!/^[a-zA-Z\s.'-]+$/.test(cleaned)) {
    return 'Please enter a valid name using letters only.';
  }
  return '';
};

const normalizePhone = (value) => value.replace(/[\s\-().]/g, '');

const validatePhone = (value) => {
  const normalized = normalizePhone(value);
  if (!normalized) return 'Please enter your WhatsApp / mobile number.';
  // Allow 10-digit Indian mobile numbers (starting 6-9) with optional +91/91/0, or 10-15 digit international format
  const indianCore = normalized.replace(/^(\+91|91|0)/, '');
  if (/^[6-9]\d{9}$/.test(indianCore)) return '';
  if (/^\+?\d{10,15}$/.test(normalized) && !/^(\d)\1{6,}$/.test(normalized)) return '';
  return 'Please enter a valid 10-digit mobile number.';
};

const checkRateLimit = () => {
  try {
    const raw = sessionStorage.getItem(RATE_LIMIT_KEY);
    const now = Date.now();
    const timestamps = raw ? JSON.parse(raw).filter((t) => now - t < 120000) : [];
    if (timestamps.length >= 3) {
      return 'Too many requests. Please wait a couple of minutes before trying again.';
    }
    const last = timestamps[timestamps.length - 1];
    if (last && now - last < 10000) {
      return 'Please wait a few seconds before submitting again.';
    }
    return '';
  } catch {
    return '';
  }
};

const recordSubmissionAttempt = () => {
  try {
    const raw = sessionStorage.getItem(RATE_LIMIT_KEY);
    const now = Date.now();
    const timestamps = raw ? JSON.parse(raw).filter((t) => now - t < 120000) : [];
    timestamps.push(now);
    sessionStorage.setItem(RATE_LIMIT_KEY, JSON.stringify(timestamps));
  } catch {
    // Ignore storage restriction errors
  }
};

const FreeDemoSection = () => {
  const shouldReduceMotion = useReducedMotion();
  const [isMobile, setIsMobile] = useState(false);

  // Unlock state persisted for current browser session
  const [isUnlocked, setIsUnlocked] = useState(false);

  // Modals
  const [pendingResource, setPendingResource] = useState(null);
  const [activeMedia, setActiveMedia] = useState(null);

  // Lead form state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const nameInputRef = useRef(null);
  const lastTriggerRef = useRef(null);
  const viewerVideoRef = useRef(null);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(UNLOCK_STORAGE_KEY) === '1') {
        setIsUnlocked(true);
      }
    } catch {
      // Ignore storage read error
    }
  }, []);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Lock background scroll & handle Escape key when either modal is open
  const isAnyModalOpen = Boolean(pendingResource || activeMedia);
  useEffect(() => {
    if (!isAnyModalOpen) return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (pendingResource && !isSubmitting) {
          closeLeadModal();
        } else if (activeMedia) {
          closeMediaModal();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isAnyModalOpen, pendingResource, activeMedia, isSubmitting]);

  // Focus first field when lead modal opens
  useEffect(() => {
    if (pendingResource) {
      const timer = setTimeout(() => {
        nameInputRef.current?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [pendingResource]);

  const closeLeadModal = () => {
    if (isSubmitting) return;
    setPendingResource(null);
    setFormError('');
    setTimeout(() => {
      lastTriggerRef.current?.focus?.();
    }, 20);
  };

  const closeMediaModal = () => {
    if (viewerVideoRef.current) {
      viewerVideoRef.current.pause();
    }
    setActiveMedia(null);
    setTimeout(() => {
      lastTriggerRef.current?.focus?.();
    }, 20);
  };

  const handleResourceClick = (resource, e) => {
    lastTriggerRef.current = e?.currentTarget || null;
    if (isUnlocked) {
      setActiveMedia(resource);
      return;
    }
    setFormError('');
    setPendingResource(resource);
  };

  const handleLeadSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting || !pendingResource) return;

    // Honeypot bot check
    if (honeypot.trim() !== '') {
      setFormError('Submission could not be processed. Please try again.');
      return;
    }

    const rateMsg = checkRateLimit();
    if (rateMsg) {
      setFormError(rateMsg);
      return;
    }

    const nameErr = validateName(fullName);
    if (nameErr) {
      setFormError(nameErr);
      return;
    }

    const phoneErr = validatePhone(phone);
    if (phoneErr) {
      setFormError(phoneErr);
      return;
    }

    const cleanName = fullName.trim();
    const cleanPhone = normalizePhone(phone);
    const submittedAt = new Date().toISOString();

    setFormError('');
    setIsSubmitting(true);

    try {
      const structuredMessage = [
        '[Free Demo Library Lead]',
        `Resource: ${pendingResource.title}`,
        `Resource ID: ${pendingResource.id}`,
        `Type: ${pendingResource.type === 'pdf' ? 'PDF Brochure' : 'Video'}`,
        `WhatsApp Updates Consent: ${marketingConsent ? 'Opted In' : 'Not Opted In'}`,
        `Timestamp: ${submittedAt}`,
      ].join(' | ');

      const { error } = await supabase.from('visitors').insert([
        {
          name: cleanName,
          email: '',
          phone: cleanPhone,
          message: structuredMessage,
          status: 'new',
        },
      ]);

      if (error) throw error;

      recordSubmissionAttempt();

      // Persist session unlock across all 7 resources
      setIsUnlocked(true);
      try {
        sessionStorage.setItem(UNLOCK_STORAGE_KEY, '1');
      } catch {
        // Ignore storage write error
      }

      const unlockedResource = pendingResource;
      setPendingResource(null);
      setActiveMedia(unlockedResource);

      // Open WhatsApp enquiry in a new tab without exposing private PII in URL
      const waText = `Hi Advait Academy! I just accessed "${unlockedResource.title}" from your Free Demo Classes library and would like to enquire about upcoming demo sessions.`;
      window.open(
        `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(waText)}`,
        '_blank',
        'noopener,noreferrer'
      );

      toast.success('Access unlocked! You can now view all free demo videos and the brochure.');
    } catch (err) {
      console.error('Free demo lead submission failed:', err);
      setFormError(
        err?.message
          ? `Could not save your details: ${err.message}`
          : 'Unable to submit right now. Please check your connection and try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const easeOut = [0.16, 1, 0.3, 1];
  const vp = { once: true, amount: 0.1 };

  return (
    <section
      id="free-demo-classes"
      className="py-10 sm:py-12 md:py-16 bg-[#F4F6F4] border-b border-black/5 w-full px-4 sm:px-6 md:px-8 lg:px-12 overflow-x-clip"
    >
      <div className="container mx-auto max-w-6xl">
        {/* Compact Section Header */}
        <div className="max-w-2xl mb-7 sm:mb-9">
          <div className="flex items-center gap-2.5 mb-2.5">
            <motion.span
              initial={shouldReduceMotion ? { scaleX: 1 } : { scaleX: 0 }}
              whileInView={{ scaleX: 1 }}
              viewport={vp}
              transition={{ duration: 0.4, ease: easeOut }}
              style={{ transformOrigin: 'left' }}
              className="w-[22px] h-[1.5px] bg-[#D4AF37] shrink-0"
            />
            <motion.span
              initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={vp}
              transition={{ duration: 0.4, delay: 0.06, ease: easeOut }}
              className="text-[12px] font-medium tracking-[0.16em] uppercase text-[#063925]"
              style={{ fontFamily: "'Inter', sans-serif" }}
            >
              FREE DEMO CLASSES
            </motion.span>
          </div>

          <motion.h2
            initial={
              shouldReduceMotion
                ? { opacity: 1, y: 0 }
                : { opacity: 0, y: isMobile ? 8 : 12 }
            }
            whileInView={{ opacity: 1, y: 0 }}
            viewport={vp}
            transition={{ duration: 0.42, ease: easeOut }}
            className="text-[28px] sm:text-[34px] lg:text-[40px] font-semibold text-[#1A3326] leading-[1.16] tracking-tight mb-3"
            style={{ fontFamily: "'Manrope', sans-serif" }}
          >
            Watch a Free Demo{' '}
            <span className="text-[#D4AF37]">Before You Enroll.</span>
          </motion.h2>

          <motion.p
            initial={
              shouldReduceMotion
                ? { opacity: 1, y: 0 }
                : { opacity: 0, y: isMobile ? 6 : 8 }
            }
            whileInView={{ opacity: 1, y: 0 }}
            viewport={vp}
            transition={{ duration: 0.4, delay: 0.08, ease: easeOut }}
            className="text-[14.5px] sm:text-[15.5px] lg:text-[16px] text-[#4A6356] font-normal leading-[1.6]"
            style={{ fontFamily: "'Inter', sans-serif" }}
          >
            Explore real ASMA sessions and learning resources to understand our practical approach to stock market education.
          </motion.p>
        </div>

        {/* Video Grid: balanced single-feature or 2-col mobile / 3-col desktop */}
        <div
          className={
            FREE_DEMO_VIDEOS.length === 1
              ? 'grid grid-cols-1 w-full'
              : 'grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5 lg:gap-6'
          }
        >
          {FREE_DEMO_VIDEOS.map((video, idx) => (
            <motion.button
              key={video.id}
              type="button"
              onClick={(e) => handleResourceClick(video, e)}
              initial={
                shouldReduceMotion
                  ? { opacity: 1, y: 0 }
                  : { opacity: 0, y: isMobile ? 8 : 12 }
              }
              whileInView={{ opacity: 1, y: 0 }}
              viewport={vp}
              transition={{
                duration: 0.38,
                delay: shouldReduceMotion ? 0 : Math.min(idx * 0.04, 0.2),
                ease: easeOut,
              }}
              className="group w-full rounded-[4px] bg-white border border-[#063925]/12 hover:border-[#063925]/50 transition-colors duration-200 overflow-hidden text-left flex flex-col cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#063925]"
            >
              {/* Thumbnail Wrapper - Preserves natural 16:9 proportions */}
              <div className="relative w-full aspect-video bg-[#0B2117] overflow-hidden">
                <img
                  src={video.thumbnailUrl}
                  alt={video.title}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-contain bg-[#0B2117]"
                />
                {/* Minimal Centered Play Indicator */}
                <span
                  aria-hidden="true"
                  className="absolute inset-0 flex items-center justify-center bg-black/10 group-hover:bg-black/20 transition-colors duration-200"
                >
                  <span className="w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#063925]/90 group-hover:bg-[#063925] border border-[#D4AF37]/75 flex items-center justify-center transition-colors duration-200">
                    <svg
                      className="w-3.5 h-3.5 sm:w-4 sm:h-4 translate-x-[1px] text-[#D4AF37]"
                      fill="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path d="M8 5.14v14l11-7-11-7z" />
                    </svg>
                  </span>
                </span>
              </div>

              {/* Card Title */}
              <div className="p-2.5 sm:p-3.5 flex-1 flex items-center">
                <h3
                  className="text-[12.5px] sm:text-[14px] font-semibold text-[#1A3326] leading-snug line-clamp-2"
                  style={{ fontFamily: "'Manrope', sans-serif" }}
                >
                  {video.title}
                </h3>
              </div>
            </motion.button>
          ))}
        </div>

        {/* Distinct Horizontal PDF Resource Card */}
        <motion.button
          type="button"
          onClick={(e) => handleResourceClick(FREE_DEMO_PDF, e)}
          initial={
            shouldReduceMotion
              ? { opacity: 1, y: 0 }
              : { opacity: 0, y: isMobile ? 8 : 12 }
          }
          whileInView={{ opacity: 1, y: 0 }}
          viewport={vp}
          transition={{ duration: 0.4, ease: easeOut }}
          className="mt-5 sm:mt-6 w-full rounded-[4px] bg-white border border-[#063925]/15 hover:border-[#063925]/55 transition-colors duration-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#063925]"
        >
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-10 h-10 rounded-[4px] bg-[#063925]/8 border border-[#063925]/15 flex items-center justify-center shrink-0 text-[#063925]">
              <svg
                className="w-5 h-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.8}
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 13h6M9 17h4"
                />
              </svg>
            </div>
            <div>
              <h3
                className="text-[15px] sm:text-[16px] font-semibold text-[#1A3326] leading-snug"
                style={{ fontFamily: "'Manrope', sans-serif" }}
              >
                {FREE_DEMO_PDF.title}
              </h3>
              <p
                className="text-[13px] sm:text-[13.5px] text-[#4A6356] mt-0.5 leading-relaxed"
                style={{ fontFamily: "'Inter', sans-serif" }}
              >
                {FREE_DEMO_PDF.subtitle}
              </p>
            </div>
          </div>

          <span
            className="inline-flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-[#063925] shrink-0 sm:pl-4"
            style={{ fontFamily: "'Inter', sans-serif" }}
          >
            <span>{isUnlocked ? 'Open Demo Class PDF' : 'Access Demo Class PDF'}</span>
            <span className="text-[#D4AF37] font-bold" aria-hidden="true">→</span>
          </span>
        </motion.button>
      </div>

      {/* =====================================================================
          LEAD-CAPTURE GATE MODAL
          ===================================================================== */}
      <AnimatePresence>
        {pendingResource && (
          <div
            className="fixed inset-0 z-[110] flex items-center justify-center p-4 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-labelledby="demo-gate-heading"
          >
            <motion.div
              initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={closeLeadModal}
              className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            />

            <motion.div
              initial={
                shouldReduceMotion
                  ? { opacity: 1, scale: 1 }
                  : { opacity: 0, scale: 0.97 }
              }
              animate={{ opacity: 1, scale: 1 }}
              exit={
                shouldReduceMotion
                  ? { opacity: 1, scale: 1 }
                  : { opacity: 0, scale: 0.97 }
              }
              transition={{ duration: 0.2, ease: easeOut }}
              className="relative z-10 w-full max-w-md bg-[#FAF9F5] border border-[#063925]/15 rounded-[6px] p-5 sm:p-7 my-auto max-h-[92vh] overflow-y-auto"
            >
              {/* Close Button */}
              <button
                type="button"
                onClick={closeLeadModal}
                disabled={isSubmitting}
                aria-label="Close modal"
                className="absolute top-4 right-4 w-8 h-8 rounded-[4px] flex items-center justify-center text-[#4A6356] hover:text-[#1A3326] hover:bg-black/5 transition-colors duration-150 cursor-pointer"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>

              {/* Selected Content Title */}
              <p
                className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#063925] mb-1.5 pr-8"
                style={{ fontFamily: "'Inter', sans-serif" }}
              >
                {pendingResource.type === 'pdf' ? 'PDF RESOURCE' : 'FREE DEMO VIDEO'}
              </p>
              <p
                className="text-[13px] font-medium text-[#4A6356] mb-3 pr-8 leading-snug"
                style={{ fontFamily: "'Inter', sans-serif" }}
              >
                {pendingResource.title}
              </p>

              <h3
                id="demo-gate-heading"
                className="text-[22px] sm:text-[24px] font-semibold text-[#1A3326] tracking-tight mb-4"
                style={{ fontFamily: "'Manrope', sans-serif" }}
              >
                Unlock Your Free Demo.
              </h3>

              {formError && (
                <div
                  role="alert"
                  className="mb-4 p-2.5 rounded-[4px] bg-red-50 border border-red-200 text-xs text-red-700 leading-normal"
                  style={{ fontFamily: "'Inter', sans-serif" }}
                >
                  {formError}
                </div>
              )}

              <form onSubmit={handleLeadSubmit} noValidate className="space-y-3.5">
                {/* Honeypot anti-spam field */}
                <div className="sr-only" aria-hidden="true">
                  <label htmlFor="demo_company_site">Website</label>
                  <input
                    id="demo_company_site"
                    name="website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                  />
                </div>

                <div>
                  <label
                    htmlFor="demo-lead-name"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[#1A3326] mb-1.5"
                    style={{ fontFamily: "'Inter', sans-serif" }}
                  >
                    Full Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    ref={nameInputRef}
                    id="demo-lead-name"
                    name="fullName"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-[#063925]/20 rounded-[4px] focus:outline-none focus:border-[#063925] text-sm text-[#1A3326] placeholder-[#4A6356]/60 transition-colors duration-150"
                    style={{ fontFamily: "'Inter', sans-serif" }}
                  />
                </div>

                <div>
                  <label
                    htmlFor="demo-lead-phone"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[#1A3326] mb-1.5"
                    style={{ fontFamily: "'Inter', sans-serif" }}
                  >
                    WhatsApp / Mobile Number <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="demo-lead-phone"
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. +91 98765 43210"
                    className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-[#063925]/20 rounded-[4px] focus:outline-none focus:border-[#063925] text-sm text-[#1A3326] placeholder-[#4A6356]/60 transition-colors duration-150"
                    style={{ fontFamily: "'Inter', sans-serif" }}
                  />
                </div>

                {/* Separate Optional WhatsApp Marketing Consent */}
                <label className="flex items-start gap-2.5 pt-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={marketingConsent}
                    onChange={(e) => setMarketingConsent(e.target.checked)}
                    className="mt-0.5 rounded border-[#063925]/30 text-[#063925] focus:ring-[#063925]"
                  />
                  <span
                    className="text-[12px] text-[#4A6356] leading-snug"
                    style={{ fontFamily: "'Inter', sans-serif" }}
                  >
                    Send me upcoming batch schedules and stock market learning updates on WhatsApp (optional).
                  </span>
                </label>

                {/* Privacy Notice */}
                <p
                  className="text-[11.5px] text-[#4A6356]/85 leading-relaxed pt-0.5"
                  style={{ fontFamily: "'Inter', sans-serif" }}
                >
                  Your details are used only to share requested demo class information and unlock all 7 resources for this session.
                </p>

                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className={`w-full min-h-[44px] py-3 bg-[#063925] hover:bg-[#0B2117] text-white text-xs font-semibold uppercase tracking-[0.14em] rounded-[4px] transition-colors duration-200 flex items-center justify-center gap-2 cursor-pointer ${
                      isSubmitting ? 'opacity-70 cursor-wait' : ''
                    }`}
                    style={{ fontFamily: "'Inter', sans-serif" }}
                  >
                    {isSubmitting ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Submitting...</span>
                      </>
                    ) : (
                      <>
                        <span>Submit &amp; Continue</span>
                        <span className="text-[#D4AF37] font-bold" aria-hidden="true">→</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* =====================================================================
          UNLOCKED MEDIA VIEWER MODAL (VIDEO OR PDF)
          ===================================================================== */}
      <AnimatePresence>
        {activeMedia && (
          <div
            className="fixed inset-0 z-[115] flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-labelledby="demo-viewer-title"
          >
            <motion.div
              initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={closeMediaModal}
              className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
            />

            <motion.div
              initial={
                shouldReduceMotion
                  ? { opacity: 1, scale: 1 }
                  : { opacity: 0, scale: 0.98 }
              }
              animate={{ opacity: 1, scale: 1 }}
              exit={
                shouldReduceMotion
                  ? { opacity: 1, scale: 1 }
                  : { opacity: 0, scale: 0.98 }
              }
              transition={{ duration: 0.2, ease: easeOut }}
              className="relative z-10 w-full max-w-4xl bg-[#0B2117] border border-white/15 rounded-[6px] overflow-hidden my-auto"
            >
              {/* Viewer Header */}
              <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 bg-[#06261A] border-b border-white/10">
                <h3
                  id="demo-viewer-title"
                  className="text-sm sm:text-base font-semibold text-white truncate"
                  style={{ fontFamily: "'Manrope', sans-serif" }}
                >
                  {activeMedia.title}
                </h3>

                <div className="flex items-center gap-2 shrink-0">
                  {activeMedia.type === 'pdf' && (
                    <a
                      href={activeMedia.pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] bg-[#D4AF37] text-[#06261A] text-[11px] font-semibold uppercase tracking-wider hover:bg-[#c5a030] transition-colors duration-150"
                      style={{ fontFamily: "'Inter', sans-serif" }}
                    >
                      <span>Open PDF</span>
                      <span aria-hidden="true">↗</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={closeMediaModal}
                    aria-label="Close viewer"
                    className="w-8 h-8 rounded-[4px] flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10 transition-colors duration-150 cursor-pointer"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              </div>

              {/* Viewer Body */}
              {activeMedia.type === 'pdf' ? (
                <div className="w-full bg-[#FAF9F5]">
                  <iframe
                    src={`${activeMedia.pdfUrl}#view=FitH`}
                    title={activeMedia.title}
                    className="w-full h-[68vh] sm:h-[75vh] border-0 bg-white"
                  />
                  <div className="px-4 py-2.5 bg-[#FAF9F5] border-t border-black/10 flex items-center justify-between text-xs text-[#4A6356] sm:hidden">
                    <span>Having trouble viewing inline on mobile?</span>
                    <a
                      href={activeMedia.pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[#063925] underline"
                    >
                      Open PDF Fullscreen
                    </a>
                  </div>
                </div>
              ) : (
                <div className="w-full aspect-video bg-black flex items-center justify-center">
                  <video
                    ref={viewerVideoRef}
                    src={activeMedia.videoUrl}
                    poster={activeMedia.thumbnailUrl}
                    controls
                    autoPlay
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-contain bg-black"
                  />
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </section>
  );
};

export default FreeDemoSection;
