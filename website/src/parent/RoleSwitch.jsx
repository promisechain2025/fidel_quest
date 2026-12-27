/* On both sign-in pages: says which one this is, and one tap to the other. */
import { Link } from 'react-router-dom'

export default function RoleSwitch({ active }) {
  return (<>
    <nav aria-label="Who is signing in?" className="tabs mx-auto mt-5 max-w-md">
      {[['parent', '/parent', 'I am a parent'], ['teacher', '/classes', 'I am a teacher']].map(([id, to, label]) => (
        <Link key={id} to={to} aria-current={id === active ? 'page' : undefined} className="tab inline-flex items-center justify-center">{label}</Link>
      ))}
    </nav>
    <p className="mt-2 text-center text-[13px]" style={{ color: 'var(--muted)' }}>Already have an account? Either form signs you in and opens the right page.</p>
  </>)
}
