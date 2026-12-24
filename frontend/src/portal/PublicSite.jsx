import logo from '../assets/mymentor-logo.png';
import lake from '../assets/lake.webp';
import './public.css';
export default function PublicSite({ path }) {
  return (
    <div className="public-site">
      <header>
        <a href="#/">
          <img src={logo} alt="MyMentor" />
        </a>
        <span>Universiti Sains Malaysia</span>
        <nav>
          {[
            ['', 'Home'],
            ['about', 'About'],
            ['services', 'Services'],
            ['forgot-password', 'Password help'],
          ].map(([route, label]) => (
            <a key={route} href={'#/' + route} className={path === route ? 'here' : ''}>
              {label}
            </a>
          ))}
          <a href="#signup">
            <b>Create student account</b>
          </a>
        </nav>
      </header>
      <main>
        {path === 'about' ? (
          <>
            <div className="split">
              <div>
                <div className="label">About MyMentor</div>
                <h1>
                  Academic advising at
                  <br />
                  Universiti Sains Malaysia
                </h1>
                <p>
                  MyMentor connects students in the School of Computer Sciences with their assigned
                  academic advisors. Together, they can discuss course choices, plan projects and
                  review progress across the semester.
                </p>
                <a href="#services">
                  <span className="link">
                    Explore mentoring services{' '}
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    >
                      <path d="M4 12H20M14 6L20 12L14 18" />
                    </svg>
                  </span>
                </a>
              </div>
              <img src={lake} alt="The campus lake at USM" />
            </div>
            <h2>How mentoring works</h2>
            <div className="steps">
              <div>
                <span>01</span>
                <h3>Meet your advisor</h3>
                <p>
                  Open My advisor to see who supports you. Choose a time and share the question you
                  want to discuss.
                </p>
              </div>
              <div>
                <span>02</span>
                <h3>Agree on a plan</h3>
                <p>
                  Discuss your options together. Your advisor records the decisions and any
                  follow-up questions in a session summary.
                </p>
              </div>
              <div>
                <span>03</span>
                <h3>Return to your notes</h3>
                <p>
                  Read the summary in My learning, add a reflection and use your notes to prepare
                  for the next meeting.
                </p>
              </div>
            </div>
            <div className="bar">
              <h3>Ready for your next consultation?</h3>
              <a href="#lecturer-login">
                <span className="link">
                  Lecturer sign in{' '}
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  >
                    <path d="M4 12H20M14 6L20 12L14 18" />
                  </svg>
                </span>
              </a>
              <a href="#login">
                <b>
                  Student sign in{' '}
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  >
                    <path d="M4 12H20M14 6L20 12L14 18" />
                  </svg>
                </b>
              </a>
            </div>
          </>
        ) : path === 'services' ? (
          <>
            <div className="hero service">
              <small>MyMentor services</small>
              <h1>Before, during and after a session</h1>
              <p>Choose your portal to see appointments, notes and follow-up tasks.</p>
            </div>
            <div className="matrix">
              <div className="tr">
                <div>Service</div>
                <div>For students</div>
                <div>For lecturers</div>
              </div>
              <div className="tr">
                <h3>Academic advising</h3>
                <p>Find your advisor’s contact details and check your semester progress.</p>
                <p>View assigned students, open individual profiles and see who needs follow-up.</p>
              </div>
              <div className="tr">
                <h3>Consultation booking</h3>
                <p>Choose an available time, set a topic and check the meeting format.</p>
                <p>Publish time slots, review your agenda and manage appointments.</p>
              </div>
              <div className="tr">
                <h3>Session records</h3>
                <p>Review your advisor’s summary and the actions you agreed on.</p>
                <p>Record decisions, next steps and questions for each student.</p>
              </div>
              <div className="tr">
                <h3>Reflections and feedback</h3>
                <p>Answer follow-up questions and share what helped you during the session.</p>
                <p>Read reflections and review feedback in the context of each session.</p>
              </div>
              <div className="tr">
                <h3>Notifications</h3>
                <p>Check booking confirmations and reminders to submit reflections.</p>
                <p>See new bookings, summaries due and recently submitted reflections.</p>
              </div>
            </div>
            <div className="bar">
              <h3>Sign in to use MyMentor services</h3>
              <a href="#lecturer-login">
                <span className="link">
                  Lecturer sign in{' '}
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  >
                    <path d="M4 12H20M14 6L20 12L14 18" />
                  </svg>
                </span>
              </a>
              <a href="#login">
                <b>
                  Student sign in{' '}
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  >
                    <path d="M4 12H20M14 6L20 12L14 18" />
                  </svg>
                </b>
              </a>
            </div>
          </>
        ) : (
          <>
            <div className="hero">
              <small>MyMentor</small>
              <h1>
                Academic mentoring
                <br />
                <span>at USM</span>
              </h1>
              <p>
                Plan your next consultation, revisit feedback and
                <br />
                follow up on the goals you set together.
              </p>
            </div>
            <article>
              <section>
                <div className="role">
                  <i>
                    <svg
                      width="28"
                      height="28"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    >
                      <path d="M2 9L12 4L22 9L12 14Z M6 11V17Q12 22 18 17V11M22 9V16" />
                    </svg>
                  </i>
                  <h2>Student portal</h2>
                </div>
                <p>
                  Book a session with your academic advisor, review your
                  <br />
                  consultation notes and submit reflections.
                </p>
                <a href="#login">
                  <b>
                    Student sign in{' '}
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    >
                      <path d="M4 12H20M14 6L20 12L14 18" />
                    </svg>
                  </b>
                </a>
              </section>
              <section>
                <div className="role">
                  <i>
                    <svg
                      width="26"
                      height="26"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    >
                      <path d="M3 4H21V17H3ZM12 17V21M8 21H16M7 13L10 10L13 12L17 8" />
                    </svg>
                  </i>
                  <h2>Lecturer portal</h2>
                </div>
                <p>
                  Set your availability, prepare for upcoming sessions and
                  <br />
                  track the progress of your assigned students.
                </p>
                <a href="#lecturer-login">
                  <b>
                    Lecturer sign in{' '}
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    >
                      <path d="M4 12H20M14 6L20 12L14 18" />
                    </svg>
                  </b>
                </a>
              </section>
            </article>
            <aside>
              New to MyMentor?{' '}
              <a href="#signup">
                <strong>Create a student account</strong>
              </a>{' '}
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinejoin="round"
                strokeLinecap="round"
              >
                <path d="M4 12H20M14 6L20 12L14 18" />
              </svg>
            </aside>
            <div className="strip">
              <div>
                <h2>About MyMentor</h2>
                <p>
                  Learn how USM students and academic advisors work together, from the first meeting
                  to the end of the semester.
                </p>
                <a href="#about">
                  <span className="link">
                    About the programme{' '}
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    >
                      <path d="M4 12H20M14 6L20 12L14 18" />
                    </svg>
                  </span>
                </a>
              </div>
              <div>
                <h2>Services</h2>
                <p>
                  Find out how to schedule a consultation, record decisions and follow up on your
                  next steps.
                </p>
                <a href="#services">
                  <span className="link">
                    Explore services{' '}
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    >
                      <path d="M4 12H20M14 6L20 12L14 18" />
                    </svg>
                  </span>
                </a>
              </div>
            </div>
          </>
        )}
      </main>
      <footer>
        Universiti Sains Malaysia · School of Computer Sciences <a href="#/">MyMentor</a>
      </footer>
    </div>
  );
}
