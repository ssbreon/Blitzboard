/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, CreditCard, Info, LogIn, Menu, Trash2, UserRound, Users } from 'lucide-react'
import { AboutDialog } from './AboutDialog'
import { clearSiteData } from '../utils/clearSiteData'

const PLANS = [
  { id: 'free', name: 'Free', price: 'Free', annual: 'No recurring charge', seats: '1 coach', limits: ['5 playbooks', '15 games', '500 plays', '500 scouting plays / reports'], detail: 'Upgrade to expand your coaching workspace.' },
  { id: 'individual', name: 'Personal', price: '$9.99', annual: '$99.90 / year, paid upfront', seats: '1 coach', limits: ['100 playbooks', '100 games', '5,000 plays', '5,000 scouting plays / reports'], detail: '14-day trial. More capacity for one coach.' },
  { id: 'team', name: 'Team', price: '$29.99', annual: '$299.90 / year, paid upfront', seats: 'Up to 20 coaches', limits: ['Unlimited* playbooks', 'Unlimited* games', 'Unlimited* plays', 'Unlimited* scouting plays / reports'], detail: '14-day trial. Shared workspace, staff roles and invitations.' },
]

const SHOWCASE = [
  { title: 'Design', description: 'Map routes, assignments, and adjustments into plays your team can use.', image: '/coach_chalkboard_banner.png', alt: 'Football coach studying route diagrams on a chalkboard' },
  { title: 'Simulate', description: 'Bring plays to life with an interactive 3D view of player movement.', image: '/football_practice.png', alt: 'Football players running a practice drill on the field' },
  { title: 'Plan', description: 'Connect practices, game plans, and your coaching staff in one place.', image: '/coaches_desk_banner.png', alt: 'Coach desk with play diagrams and planning notes' },
]

/** Render sign-in, plan selection, and product information before authentication. */
export function StartupPage({ development = false, cloudAuth = false, invitation = false, onSignIn, busy = false }) {
  const [firstVisit] = useState(() => {
    try { return localStorage.getItem('blitzboard:welcome-seen') !== 'true' } catch { return true }
  })
  const [plan, setPlan] = useState('free')
  const [clearing, setClearing] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const menuRef = useRef(null)
  const menuTriggerRef = useRef(null)

  useEffect(() => {
    if (!menuOpen) return undefined
    function closeOnOutsideClick(event) {
      if (!menuRef.current?.contains(event.target)) setMenuOpen(false)
    }
    function closeOnEscape(event) {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        menuTriggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [menuOpen])

  // Persist that the welcome screen was visited before handing off to authentication.
  function continueToSignIn(selectedPlan = plan) {
    try { localStorage.setItem('blitzboard:welcome-seen', 'true') } catch { }
    onSignIn(selectedPlan)
  }

  // Scroll to plan details when available, otherwise continue without a requested plan.
  function handlePurchaseSubscription() {
    setMenuOpen(false)
    const membership = document.getElementById('startup-membership')
    if (membership) {
      membership.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
    continueToSignIn(null)
  }

  // Clear accessible site data only after explicit confirmation.
  async function handleClearSiteCache() {
    setMenuOpen(false)
    if (!window.confirm('Clear this site\'s browser data? You may need to sign in again, and local preferences will be removed.')) return
    setClearing(true)
    const { incomplete } = await clearSiteData()
    window.alert(`${incomplete ? 'Some site data could not be cleared.' : 'Accessible site data was cleared.'} Use your browser settings to remove HTTP-only cookies, browser cache, or data in other tabs.`)
    window.location.reload()
  }

  return <main className={`startup-page${invitation ? ' startup-invitation' : ''}`}>
    <header className="startup-brand">
      <img src="/blitzboard-mark.svg" alt="" aria-hidden="true" />
      <span>
        BLITZBOARD <span>Studio</span>
      </span>
      {development && <span className="startup-environment">Local development</span>}
      <div className="startup-menu-control" ref={menuRef}>
        <button
          ref={menuTriggerRef}
          type="button"
          className="hamburger-button"
          aria-label="Open startup actions"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title="Startup actions"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <Menu size={19} aria-hidden="true" />
        </button>
        {menuOpen && (
          <div
            className="toolbar-dropdown startup-menu-dropdown"
            role="menu"
            aria-label="Startup actions"
          >
            <div className="account-menu-section-label">Actions</div>
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              disabled={busy || clearing}
              onClick={() => {
                setMenuOpen(false)
                continueToSignIn(invitation || cloudAuth ? null : plan)
              }}
            >
              <LogIn className="menu-item-icon" aria-hidden="true" />
              <span>Sign In</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              disabled={busy || clearing}
              onClick={handlePurchaseSubscription}
            >
              <CreditCard className="menu-item-icon" aria-hidden="true" />
              <span>Purchase Subscription</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              disabled={busy || clearing}
              onClick={handleClearSiteCache}
            >
              <Trash2 className="menu-item-icon" aria-hidden="true" />
              <span>{clearing ? 'Clearing site cache...' : 'Clear Site Cache'}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              disabled={busy || clearing}
              onClick={() => {
                setMenuOpen(false)
                setAboutOpen(true)
              }}
            >
              <Info className="menu-item-icon" aria-hidden="true" />
              <span>About</span>
            </button>
          </div>
        )}
      </div>
    </header>
    <section className="startup-welcome" aria-labelledby="startup-title">
      <div>
        <h1 id="startup-title">
          {invitation
            ? 'Your Blitzboard Studio invitation'
            : firstVisit
              ? 'Welcome to Blitzboard Studio'
              : 'Blitzboard Studio'}
        </h1>
        <p id={invitation ? 'startup-invitation-help' : undefined}>
          {invitation ? (
            cloudAuth ? (
              <>
                <strong>First time using Blitzboard?</strong> On the next screen, select{' '}
                <strong>"Create one"</strong> and use the email address that received your
                invitation. Already have an account? Sign in with that email to review and accept
                your invitation.
              </>
            ) : (
              'Sign in using the email address that received your invitation to review and accept it.'
            )
          ) : (
            'Design football plays, simulate them in 3D, build playbooks, plan practices and games, and keep your coaching staff on the same page.'
          )}
        </p>
      </div>
      <div className="startup-sign-in">
        <button
          type="button"
          className="dialog-create"
          disabled={busy || clearing}
          aria-describedby={invitation ? 'startup-invitation-help' : undefined}
          onClick={() => continueToSignIn(invitation || cloudAuth ? null : plan)}
        >
          {busy
            ? 'Signing in...'
            : invitation
              ? 'Sign in to accept invitation'
              : development
                ? `Sign in to ${PLANS.find((item) => item.id === plan).name}`
                : 'Continue to sign in'}
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>
    </section>
    {!invitation && (
      <section className="startup-showcase" aria-labelledby="startup-showcase-title">
        <div className="startup-showcase-inner">
          <h2 id="startup-showcase-title">From first idea to game day</h2>
          <div className="startup-showcase-grid">
            {SHOWCASE.map((item) => (
              <article className="startup-showcase-item" key={item.title}>
                <img src={item.image} alt={item.alt} />
                <div className="startup-showcase-copy">
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                </div>
              </article>
            ))}
          </div>
          {firstVisit && !cloudAuth && (
            <a className="startup-pricing-link" href="#startup-membership">
              View plans and pricing <ArrowRight size={16} aria-hidden="true" />
            </a>
          )}
        </div>
      </section>
    )}
    {!invitation && !cloudAuth && (
      <section
        id="startup-membership"
        className="startup-membership"
        aria-labelledby="startup-membership-title"
      >
        <div className="startup-membership-heading">
          <h2 id="startup-membership-title">
            {development ? 'Choose a coaching account' : 'Choose your subscription'}
          </h2>
          <p>USD. Taxes included in paid plans.</p>
        </div>
        <fieldset className="startup-plans" disabled={busy || clearing}>
          <legend className="sr-only">Subscription tier</legend>
          {PLANS.map((item) => (
            <label
              key={item.id}
              className={`startup-plan${plan === item.id ? ' is-selected' : ''}`}
            >
              <div className="startup-plan-heading">
                {item.id === 'team' ? (
                  <Users size={20} aria-hidden="true" />
                ) : (
                  <UserRound size={20} aria-hidden="true" />
                )}
                <h3>{item.name}</h3>
                <input
                  type="radio"
                  name="startup-plan"
                  value={item.id}
                  checked={plan === item.id}
                  onChange={() => setPlan(item.id)}
                />
              </div>
              <p className="startup-price">
                <strong>{item.price}</strong>
                {item.id !== 'free' && <span> / month</span>}
              </p>
              <p className="startup-annual">{item.annual}</p>
              <p className="startup-seats">{item.seats}</p>
              <ul>
                {item.limits.map((limit) => (
                  <li key={limit}>
                    <Check size={15} aria-hidden="true" />
                    {limit}
                  </li>
                ))}
              </ul>
              <p className="startup-plan-detail">{item.detail}</p>
            </label>
          ))}
        </fieldset>
      </section>
    )}
    <footer className="startup-copyright">
      <div>© 2027 Seventh Star Technologies LLC. All Rights Reserved.</div>
    </footer>
    {aboutOpen && <AboutDialog onClose={() => setAboutOpen(false)} />}
  </main>
}