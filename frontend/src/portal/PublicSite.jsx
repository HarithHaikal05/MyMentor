import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  Award,
  BellRing,
  BookOpenCheck,
  CalendarCheck2,
  CalendarDays,
  ChevronRight,
  FileText,
  GraduationCap,
  HeartHandshake,
  Menu,
  MessageSquareHeart,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import logo from '../assets/mymentor-logo.png';
import studyImg from '../assets/study.webp';
import lakeImg from '../assets/lake.webp';
import libraryImg from '../assets/library.webp';
import './public.css';

const HERO_SLIDES = [
  {
    src: studyImg,
    alt: 'USM students collaborating in a campus study space',
    caption: 'USM Study Spaces',
  },
  {
    src: lakeImg,
    alt: 'The campus lake at Universiti Sains Malaysia',
    caption: 'USM Campus Lake',
  },
  {
    src: libraryImg,
    alt: 'Quiet study hall at the USM library',
    caption: 'USM Library',
  },
];

const NAV_SECTIONS = [
  { id: 'home', label: 'Home' },
  { id: 'about', label: 'About' },
  { id: 'services', label: 'Services' },
  { id: 'portals', label: 'Portals' },
];

const ABOUT_STEPS = [
  {
    num: '01',
    icon: Users,
    title: 'Meet your advisor',
    body: 'Find your assigned academic advisor, check available consultation hours, and choose a time that fits your timetable.',
  },
  {
    num: '02',
    icon: CalendarCheck2,
    title: 'Discuss & plan together',
    body: 'Talk through course choices, coursework progress, and goals. Your advisor records agreed actions and follow-up questions.',
  },
  {
    num: '03',
    icon: BookOpenCheck,
    title: 'Reflect & stay on track',
    body: 'Revisit consultation notes anytime, submit your post-session reflection, and track your semester mentoring progress.',
  },
];

const SERVICES_BY_ROLE = {
  student: [
    {
      icon: HeartHandshake,
      title: 'Academic advising',
      body: 'View your assigned advisor’s profile and contact details, and keep track of your required sessions each semester.',
    },
    {
      icon: CalendarDays,
      title: 'Consultation booking',
      body: 'Browse open slots, request alternative times when needed, and see whether your session is online or in person.',
    },
    {
      icon: FileText,
      title: 'Session records',
      body: 'Read every advisor summary, action item, and follow-up question in one calm, organized learning history.',
    },
    {
      icon: MessageSquareHeart,
      title: 'Reflections & feedback',
      body: 'Answer follow-up prompts and share honest feedback after each consultation to guide future support.',
    },
    {
      icon: BellRing,
      title: 'Timely notifications',
      body: 'Receive instant updates when new slots open, before upcoming meetings, and when reflections are ready.',
    },
    {
      icon: Award,
      title: 'Academic profile & grades',
      body: 'See your official programme details, GPA, CGPA, and completed course grades alongside your mentoring progress.',
    },
  ],
  lecturer: [
    {
      icon: Users,
      title: 'Mentee overview',
      body: 'See all assigned mentees at a glance, filter by semester target progress, and open each student’s academic profile.',
    },
    {
      icon: CalendarDays,
      title: 'Consultation hours',
      body: 'Publish weekly availability in seconds, block unavailable days, and accept or counter student time requests.',
    },
    {
      icon: FileText,
      title: 'Structured summaries',
      body: 'Document consultation outcomes, next steps, and tailored follow-up questions immediately after each session.',
    },
    {
      icon: Sparkles,
      title: 'Sentiment insights',
      body: 'Review student feedback with automated sentiment analysis to spot stress or academic risk early.',
    },
    {
      icon: BellRing,
      title: 'Smart advisor alerts',
      body: 'Stay informed on new bookings, cancellations, 24-hour meeting reminders, and newly submitted reflections.',
    },
    {
      icon: ShieldCheck,
      title: 'Compliance & escalation',
      body: 'Track compulsory consultation requirements and escalate non-compliance cases directly to the Dean Office.',
    },
  ],
};

export default function PublicSite({ path }) {
  const [slideIndex, setSlideIndex] = useState(0);
  const [activeSection, setActiveSection] = useState('home');
  const [serviceTab, setServiceTab] = useState('student');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const rootRef = useRef(null);

  // Auto-advance the 3 USM campus photos unless reduced motion is preferred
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

  // Smooth-scroll to section when arriving via #about or #services URL
  useEffect(() => {
    if (path === 'about' || path === 'services') {
      const id = path;
      const frame = window.requestAnimationFrame(() => {
        const el = document.getElementById(id);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      return () => window.cancelAnimationFrame(frame);
    }
    return undefined;
  }, [path]);

  // Highlight active section in navbar + reveal elements gently on scroll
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
      { rootMargin: '-25% 0px -55% 0px', threshold: [0.1, 0.35, 0.6] },
    );

    NAV_SECTIONS.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (el) sectionObserver.observe(el);
    });

    const revealNodes = root.querySelectorAll('.pub-reveal');
    const revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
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

  const activeServices = SERVICES_BY_ROLE[serviceTab];

  return (
    <div className="public-site" ref={rootRef}>
      <header className="pub-header">
        <div className="pub-header-inner">
          <div className="pub-brand-group">
            <button
              type="button"
              className="pub-brand-btn"
              onClick={() => scrollToSection('home')}
              aria-label="MyMentor home"
            >
              <img src={logo} alt="MyMentor" />
            </button>
            <span className="pub-uni-tag">Universiti Sains Malaysia</span>
          </div>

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

          <div className="pub-header-actions">
            <button
              type="button"
              className="pub-btn pub-btn-ghost"
              onClick={() => scrollToSection('portals')}
            >
              Sign in
            </button>
            <a className="pub-btn pub-btn-primary" href="#signup">
              Create account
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
        {/* HERO — Animated 3-Photo USM Campus Showcase */}
        <section id="home" className="pub-hero">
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

          <div className="pub-hero-content">
            <span className="pub-eyebrow">School of Computer Sciences · USM</span>
            <h1>
              Academic mentoring
              <br />
              <span>made calmer at USM</span>
            </h1>
            <p className="pub-hero-lead">
              One shared space for students and academic advisors to book consultations, capture
              session notes, reflect on progress, and stay supported throughout every semester.
            </p>

            <div className="pub-hero-actions">
              <a className="pub-btn pub-btn-light" href="#login">
                <GraduationCap size={18} />
                <span>Student sign in</span>
                <ArrowRight size={16} />
              </a>
              <a className="pub-btn pub-btn-gold" href="#lecturer-login">
                <Users size={18} />
                <span>Lecturer sign in</span>
                <ArrowRight size={16} />
              </a>
            </div>

            <p className="pub-hero-sub">
              New USM student?{' '}
              <a href="#signup">
                Create a student account <ArrowRight size={14} />
              </a>
            </p>
          </div>

          <div className="pub-hero-controls">
            <span className="pub-slide-caption">{HERO_SLIDES[slideIndex].caption}</span>
            <div className="pub-slide-dots" role="tablist" aria-label="Campus scenes">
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
        </section>

        {/* ABOUT — How academic mentoring works */}
        <section id="about" className="pub-section">
          <div className="pub-about-split pub-reveal">
            <div className="pub-about-copy">
              <span className="pub-section-label">About MyMentor</span>
              <h2>Structured academic advising from week one to graduation</h2>
              <p>
                MyMentor connects undergraduate students in the USM School of Computer Sciences with
                their assigned academic advisors. Instead of scattered emails and forgotten notes,
                every consultation, reflection, and milestone stays organized in one place.
              </p>
              <div className="pub-highlights">
                <span>In-person &amp; online slots</span>
                <span>Semester compliance tracking</span>
                <span>Verified session records</span>
              </div>
            </div>

            <div className="pub-about-visual">
              <img src={lakeImg} alt="Universiti Sains Malaysia campus lake" />
              <div className="pub-visual-badge">
                <strong>Built for USM mentoring</strong>
                <span>Clear, consistent support for both students and advisors</span>
              </div>
            </div>
          </div>

          <div className="pub-steps-grid">
            {ABOUT_STEPS.map((step, idx) => {
              const Icon = step.icon;
              return (
                <article
                  key={step.num}
                  className={`pub-glass-card pub-step-card pub-reveal pub-delay-${idx + 1}`}
                >
                  <div className="pub-step-top">
                    <span className="pub-step-icon" aria-hidden="true">
                      <Icon size={20} />
                    </span>
                    <span className="pub-step-num">{step.num}</span>
                  </div>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </article>
              );
            })}
          </div>
        </section>

        {/* SERVICES — Interactive Student / Lecturer Feature Showcase */}
        <section id="services" className="pub-section">
          <div className="pub-section-head pub-reveal">
            <div>
              <span className="pub-section-label">Services</span>
              <h2>Before, during, and after every session</h2>
              <p>
                Explore how MyMentor supports each side of the academic mentoring partnership.
              </p>
            </div>

            <div className="pub-segment" role="tablist" aria-label="View services by role">
              <button
                type="button"
                role="tab"
                aria-selected={serviceTab === 'student'}
                className={
                  'pub-segment-btn' + (serviceTab === 'student' ? ' is-active is-student' : '')
                }
                onClick={() => setServiceTab('student')}
              >
                <GraduationCap size={16} />
                <span>For Students</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={serviceTab === 'lecturer'}
                className={
                  'pub-segment-btn' + (serviceTab === 'lecturer' ? ' is-active is-lecturer' : '')
                }
                onClick={() => setServiceTab('lecturer')}
              >
                <Users size={16} />
                <span>For Lecturers</span>
              </button>
            </div>
          </div>

          <div key={serviceTab} className="pub-services-grid pub-tab-animate">
            {activeServices.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.title}
                  className={
                    'pub-glass-card pub-service-card ' +
                    (serviceTab === 'lecturer' ? 'is-lecturer' : 'is-student')
                  }
                >
                  <span className="pub-service-icon" aria-hidden="true">
                    <Icon size={20} />
                  </span>
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                </article>
              );
            })}
          </div>
        </section>

        {/* PORTALS — Distinct Student vs Lecturer Entry */}
        <section id="portals" className="pub-section">
          <div className="pub-section-head pub-reveal">
            <div>
              <span className="pub-section-label">Get started</span>
              <h2>Choose your portal to sign in</h2>
              <p>Each role has a dedicated workspace tailored to its mentoring workflow.</p>
            </div>
          </div>

          <div className="pub-portals-grid">
            <article className="pub-glass-card pub-portal-card is-student pub-reveal pub-delay-1">
              <div className="pub-portal-head">
                <span className="pub-portal-icon" aria-hidden="true">
                  <GraduationCap size={24} />
                </span>
                <div>
                  <span className="pub-portal-tag">Student portal</span>
                  <h3>For USM students</h3>
                </div>
              </div>
              <p>
                Book consultations with your assigned academic advisor, review consultation notes,
                submit reflections, and view your GPA, CGPA, and course grades.
              </p>
              <div className="pub-portal-actions">
                <a className="pub-btn pub-btn-primary" href="#login">
                  <span>Student sign in</span>
                  <ArrowRight size={16} />
                </a>
                <a className="pub-btn pub-btn-ghost" href="#signup">
                  Create account
                </a>
              </div>
            </article>

            <article className="pub-glass-card pub-portal-card is-lecturer pub-reveal pub-delay-2">
              <div className="pub-portal-head">
                <span className="pub-portal-icon" aria-hidden="true">
                  <Users size={24} />
                </span>
                <div>
                  <span className="pub-portal-tag">Lecturer portal</span>
                  <h3>For academic advisors</h3>
                </div>
              </div>
              <p>
                Manage consultation hours, review upcoming appointments, record session summaries,
                track mentee progress, and inspect student feedback sentiment.
              </p>
              <div className="pub-portal-actions">
                <a className="pub-btn pub-btn-gold" href="#lecturer-login">
                  <span>Lecturer sign in</span>
                  <ArrowRight size={16} />
                </a>
              </div>
            </article>
          </div>
        </section>
      </main>

      <footer className="pub-footer">
        <div className="pub-footer-inner">
          <span>Universiti Sains Malaysia · School of Computer Sciences</span>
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
