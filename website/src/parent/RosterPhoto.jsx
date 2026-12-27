/* Teacher roster: a student's photo, when their parent added one, so the
   teacher can tell the children apart. The bytes are fetched with the
   teacher's sign-in token from the class photo route, which checks that
   this teacher owns the class. Students without a photo show their name
   only, as before. Only rendered when the roster says studentPhotos. */
import { usePhotoUrl } from './KidPhoto.jsx'
import { rosterPhotoUrl } from './parentApi.js'

export function RosterPhoto({ code, student, size = 36 }) {
  const url = usePhotoUrl(student?.hasPhoto ? () => rosterPhotoUrl(code, student.id) : null, [code, student?.id, student?.hasPhoto])
  if (!student?.hasPhoto || !url) {
    return <span aria-hidden="true" className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: 'var(--paper-2, #eee)', border: '1px dashed var(--line)' }} />
  }
  return <img src={url} width={size} height={size} alt={`${student.name}'s photo`} data-testid="roster-photo" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
}
