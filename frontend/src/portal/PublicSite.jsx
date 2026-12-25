import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  BookOpenCheck,
  CalendarCheck2,
  CheckCircle2,
  ChevronRight,
  Menu,
  Users,
  X,
} from 'lucide-react';
import logo from '../assets/mymentor-logo.png';
import studyImg from '../assets/study.webp';
import lakeImg from '../assets/lake.webp';
import libraryImg from '../assets/library.webp';
import gateImg from '../assets/usm-gate.jpg';
import './public.css';

const HERO_SLIDES = [
  {
    src: studyImg,
    caption: 'USM Convocation · Graduates',
  },
  {
    src: libraryImg,
    caption: 'USM Main Campus · Penang',
  },
  {
    src: lakeImg,
    caption: 'Tasik Harapan · USM',
  },
  {
    src: gateImg,
    caption: 'Universiti Sains Malaysia',
  },
];

const MARQUEE_ITEMS = [
  'Universiti Sains Malaysia',
  'School of Computer Sciences',
  'Real-Time Consultation Booking',
  'Structured Session Summaries',
  'Student Reflections & Feedback',
  'VADER Sentiment Insights',
  'Official GPA & Course Grades',
  'Direct Dean Office Escalation',
  'Smart 24-Hour Reminders',
];

const NAV_SECTIONS = [
  { id: 'home', label: 'Home' },
  { id: 'about', label: 'How it works' },
];

const APPROACH_PANELS = [
  {
    num: '01',
    tag: 'Connect',
    icon: Users,
    title: 'Meet your assigned advisor',
    summary:
      'Every undergraduate in the School of Computer Sciences is paired with an academic advisor. View their profile, browse open hours, and book online or in-person consultations in seconds.',
    bullets: [
      'Live availability calendar',
      'Flexible appointment proposals',
      'Instant booking confirmations',
    ],
    image: libraryImg,
    imageAlt: 'USM Main Campus entrance in Penang',
  },
  {
    num: '02',
    tag: 'Collaborate',
    icon: CalendarCheck2,
    title: 'Discuss, plan, and record together',
    summary:
      'Focus on meaningful academic conversations — course planning, coursework workload, or FYP direction — while MyMentor captures summaries, action items, and follow-up questions.',
    bullets: [
      'Verified attendance tracking',
      'Structured advisor summaries',
      'Follow-up action prompts',
    ],
    image: lakeImg,
    imageAlt: 'Tasik Harapan lake at Universiti Sains Malaysia',
  },
  {
    num: '03',
    tag: 'Grow',
    icon: BookOpenCheck,
    title: 'Reflect, improve, and graduate strong',
    summary:
      'Submit post-session reflections, review your official GPA, CGPA, and course grades alongside mentoring progress, and stay supported with early sentiment insights.',
    bullets: [
      'Private reflection & feedback',
      'GPA, CGPA & course grades view',
      'Early wellbeing & risk support',
    ],
    image: studyImg,
    imageAlt: 'USM graduates celebrating convocation in purple regalia',
  },
];

export default function PublicSite({ path }) {
  const [slideIndex, setSlideIndex] = useState(0);
  const [activePanel, setActivePanel] = useState(0);
  const [activeSection, setActiveSection] = useState('home');
  const [scrolled, setScrolled] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const rootRef = useRef(null);

  // Subtle sticky shadow state on scroll
  useEffect(() => {
    function onScroll() {
      setScrolled(window.scrollY > 18);
    }
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Auto-cycle hero USM photos smoothly
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return undefined;

    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [slideIndex]);

  // Auto-cycle the 3-panel expanding accordion gently (resets on click)
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return undefined;

    const timer = window.setInterval(() => {
      setActivePanel((prev) => (prev + 1) % APPROACH_PANELS.length);
    }, 7500);
    return () => window.clearInterval(timer);
  }, [activePanel]);

  // Smooth-scroll when arriving via #about URL
  useEffect(() => {
    if (path === 'about') {
      const frame = window.requestAnimationFrame(() => {
        const el = document.getElementById('about');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      return () => window.cancelAnimationFrame(frame);
    }
    return undefined;
  }, [path]);

  // Scroll-spy for navbar + blur-to-crisp reveal animations
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === 'undefined') return undefined;

    const sectionObserver = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible.length > 0) {
          setActiveSection(visible[0].target.id);
        }
      },
      { rootMargin: '-22% 0px -58% 0px', threshold: [0.1, 0.3, 0.55] },
    );

    NAV_SECTIONS.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (el) sectionObserver.observe(el);
    });

    const revealNodes = root.querySelectorAll('.pub-reveal, .pub-blur-reveal');
    const revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.08 },
    );

    revealNodes.forEach((node) => revealObserver.observe(node));

    return () => {
      sectionObserver.disconnect();
      revealObserver.disconnect();
    };
  }, []);

  function scrollToSection(id) {
    setMobileNavOpen(false);
    setActiveSection(id);
    if (id === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  return (
    <div className="public-site" ref={rootRef}>
      {/* SINGLE TOP-RIGHT SIGN IN HEADER */}
      <header className={'pub-header' + (scrolled ? ' is-scrolled' : '')}>
        <div className="pub-header-inner">
          <div className="pub-header-left">
            <button
              type="button"
              className="pub-brand-btn"
              onClick={() => scrollToSection('home')}
              aria-label="MyMentor home"
            >
              <img src={logo} alt="MyMentor" />
            </button>
            <span className="pub-uni-divider" aria-hidden="true" />
            <span className="pub-uni-tag">Universiti Sains Malaysia</span>

            <nav className="pub-nav" aria-label="Primary">
              {NAV_SECTIONS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  className={'pub-nav-link' + (activeSection === id ? ' is-active' : '')}
                  onClick={() => scrollToSection(id)}
                >
                  {label}
                </button>
              ))}
            </nav>
          </div>

          <div className="pub-header-actions">
            <a className="pub-header-text-link" href="#lecturer-login">
              Lecturer sign in
            </a>
            <a className="pub-btn pub-btn-ghost pub-btn-sm" href="#login">
              Student sign in
            </a>
            <a className="pub-btn pub-btn-primary pub-btn-sm" href="#signup">
              <span>Create account</span>
              <ArrowRight size={15} />
            </a>
            <button
              type="button"
              className="pub-mobile-toggle"
              aria-expanded={mobileNavOpen}
              aria-label={mobileNavOpen ? 'Close menu' : 'Open menu'}
              onClick={() => setMobileNavOpen((prev) => !prev)}
            >
              {mobileNavOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <div className="pub-mobile-drawer">
            <div className="pub-mobile-links">
              {NAV_SECTIONS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  className={'pub-mobile-link' + (activeSection === id ? ' is-active' : '')}
                  onClick={() => scrollToSection(id)}
                >
                  <span>{label}</span>
                  <ChevronRight size={16} />
                </button>
              ))}
            </div>
            <div className="pub-mobile-ctas">
              <a className="pub-btn pub-btn-primary" href="#login">
                Student sign in
              </a>
              <a className="pub-btn pub-btn-gold" href="#lecturer-login">
                Lecturer sign in
              </a>
              <a className="pub-btn pub-btn-ghost" href="#signup">
                Create student account
              </a>
            </div>
          </div>
        )}
      </header>

      <main className="pub-main">
        {/* FULL-BLEED HERO BAND (Ken Burns 4-photo USM campus showcase) */}
        <section id="home" className="pub-hero pub-hero-clean">
          <div className="pub-hero-media" aria-hidden="true">
            {HERO_SLIDES.map((slide, idx) => (
              <div
                key={slide.caption}
                className={'pub-hero-slide' + (idx === slideIndex ? ' is-active' : '')}
                style={{ backgroundImage: `url(${slide.src})` }}
              />
            ))}
            <div className="pub-hero-scrim" />
          </div>

          <div className="pub-container pub-hero-grid">
            <div className="pub-hero-content">
              <span className="pub-eyebrow pub-hero-in" style={{ '--d': '0.05s' }}>
                School of Computer Sciences · Universiti Sains Malaysia
              </span>

              <h1 className="pub-hero-in" style={{ '--d': '0.16s' }}>
                Guidance first<span className="pub-accent-dot">.</span>
                <br />
                <span>Mentoring made clear</span>
                <span className="pub-accent-dot">.</span>
              </h1>

              <p className="pub-hero-lead pub-hero-in" style={{ '--d': '0.28s' }}>
                MyMentor brings USM students and academic advisors into one calm workspace —
                from booking consultations and capturing session summaries to reflections,
                grades, and semester compliance.
              </p>

              <div className="pub-hero-actions pub-hero-in" style={{ '--d': '0.4s' }}>
                <button
                  type="button"
                  className="pub-btn pub-btn-outline-light"
                  onClick={() => scrollToSection('about')}
                >
                  <span>How it works</span>
                  <ArrowRight size={16} />
                </button>
              </div>

              <div className="pub-hero-trust pub-hero-in" style={{ '--d': '0.52s' }}>
                <span>
                  <CheckCircle2 size={15} /> Official USM Mentoring Workflow
                </span>
                <span>
                  <CheckCircle2 size={15} /> Online &amp; In-Person Consultations
                </span>
                <span>
                  <CheckCircle2 size={15} /> Sentiment &amp; Progress Insights
                </span>
              </div>
            </div>

            <div className="pub-hero-controls pub-hero-in" style={{ '--d': '0.55s' }}>
              <span className="pub-slide-caption">{HERO_SLIDES[slideIndex].caption}</span>
              <div className="pub-slide-dots" role="tablist" aria-label="USM campus scenes">
                {HERO_SLIDES.map((slide, idx) => (
                  <button
                    key={slide.caption}
                    type="button"
                    role="tab"
                    aria-selected={idx === slideIndex}
                    aria-label={`Show ${slide.caption}`}
                    className={'pub-slide-dot' + (idx === slideIndex ? ' is-active' : '')}
                    onClick={() => setSlideIndex(idx)}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* FULL-BLEED MASKED MARQUEE STRIP */}
        <div className="pub-marquee-band" aria-label="MyMentor platform highlights">
          <div className="pub-marquee-mask">
            <div className="pub-marquee-track">
              {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((item, i) => (
                <span key={`${item}-${i}`} className="pub-marquee-item">
                  <span className="pub-marquee-dot" aria-hidden="true" />
                  {item}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* ABOUT / HOW IT WORKS — Interactive 3-Panel Expanding Photo Accordion */}
        <section id="about" className="pub-band pub-band-cream">
          <div className="pub-container">
            <div className="pub-band-head">
              <div className="pub-blur-reveal">
                <span className="pub-section-label">How mentoring works</span>
                <h2>Three calm steps across every USM semester</h2>
              </div>
              <p className="pub-band-sub pub-reveal">
                Select any stage below to see how MyMentor keeps students and academic advisors
                aligned from the first consultation to convocation.
              </p>
            </div>

            <div className="pub-liquid-panels pub-reveal" role="tablist" aria-label="Mentoring stages">
              {APPROACH_PANELS.map((panel, idx) => {
                const isOpen = idx === activePanel;
                const Icon = panel.icon;
                return (
                  <article
                    key={panel.num}
                    role="tab"
                    tabIndex={0}
                    aria-selected={isOpen}
                    className={'pub-liquid-card' + (isOpen ? ' is-open' : '')}
                    onClick={() => setActivePanel(idx)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActivePanel(idx);
                      }
                    }}
                  >
                    <div
                      className="pub-liquid-bg"
                      style={{ backgroundImage: `url(${panel.image})` }}
                      aria-hidden="true"
                    />
                    <div className="pub-liquid-overlay" aria-hidden="true" />

                    <div className="pub-liquid-inner">
                      <div className="pub-liquid-top">
                        <span className="pub-liquid-num">{panel.num}</span>
                        <span className="pub-liquid-tag">
                          <Icon size={14} /> {panel.tag}
                        </span>
                      </div>

                      <div className="pub-liquid-content">
                        <h3>{panel.title}</h3>
                        <p className="pub-liquid-summary">{panel.summary}</p>
                        <ul className="pub-liquid-bullets">
                          {panel.bullets.map((bullet) => (
                            <li key={bullet}>
                              <CheckCircle2 size={15} />
                              <span>{bullet}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {isOpen && (
                        <div className="pub-liquid-progress" aria-hidden="true">
                          <span key={activePanel} />
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* MINIMAL FOOTER */}
      <footer className="pub-footer">
        <div className="pub-container pub-footer-inner">
          <div className="pub-footer-brand">
            <strong>MyMentor</strong>
            <span>Universiti Sains Malaysia · School of Computer Sciences</span>
          </div>
          <div className="pub-footer-links">
            <a href="#forgot-password">Password help</a>
            <button
              type="button"
              className="pub-top-btn"
              onClick={() => scrollToSection('home')}
            >
              <span>Back to top</span>
              <ArrowUp size={14} />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
