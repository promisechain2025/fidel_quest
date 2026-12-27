# Classroom slice 1: screenshots

Phone size (Pixel 7). Fake demo data only ("Demo Kid A/B", `@easygeez.com`, a made-up Meet link).
Retake with `E2E_SHOTS=docs/pr-classroom-m1-screenshots npm run e2e:classroom`.

## Website: parent sign-in

### Sign in

![Sign in](web-01-parent-sign-in.jpg)

### Wrong password

![Wrong password](web-02-sign-in-wrong-password.jpg)

### Offline

![Offline](web-03-sign-in-offline.jpg)

### Create account

![Create account](web-04-create-parent-account.jpg)

## Website: dashboard

### Children

![Children](web-05-dashboard-children.jpg)

### Empty

![Empty](web-14-dashboard-empty.jpg)

### Loading

![Loading](web-15-dashboard-loading.jpg)

### Error

![Error](web-16-dashboard-error.jpg)

## Website: create, edit, remove a child

### Add child

![Add child](web-06-add-child-form.jpg)

### Validation

![Validation](web-07-add-child-validation.jpg)

### Offline

![Offline](web-17-add-child-offline.jpg)

### Edit

![Edit](web-09-edit-child.jpg)

### Remove

![Remove](web-11-remove-child-confirm.jpg)

## Website: child details

### Details

![Details](web-12-child-details.jpg)

### No class, no progress

![No class, no progress](web-08-child-details-empty.jpg)

### One-time code

![One-time code](web-13-device-code.jpg)

### Wrong class code

![Wrong class code](web-10-join-class-wrong-code.jpg)

## App: home screen, not connected (classroom on)

The eGeez app is a standalone kids' learning app. With the classroom switched on and the build pointed at the API, a profile no parent connected to eGeez Academy sees the home screen exactly as on main: no class card, no academy wording, no request to `/api/classroom/*`.

### Home, not connected, classroom on

![Home, not connected](app-14-home-unconnected-flag-on.jpg)

### Home, after disconnecting

![Home after disconnect](app-19-home-after-disconnect.jpg)

## App: today's class card (only for a profile a parent connected to eGeez Academy)

### Join open

![Join open](app-01-today-class-join-open.jpg)

### Grown-up check

![Grown-up check](app-02-join-grown-up-check.jpg)

### Before Join opens

![Before Join opens](app-03-today-class-before-join.jpg)

### Loading

![Loading](app-04-today-class-loading.jpg)

### No class

![No class](app-05-today-class-none.jpg)

### No link yet

![No link yet](app-06-today-class-no-link.jpg)

### Offline, saved

![Offline, saved](app-07-today-class-offline.jpg)

### Offline, nothing saved

![Offline, nothing saved](app-10-today-class-offline-empty.jpg)

### Error, saved

![Error, saved](app-08-today-class-error-saved.jpg)

### Error

![Error](app-09-today-class-error.jpg)

### Home, connected

![Home, connected](app-16-home-connected.jpg)

## App: Grown-Ups > Practice report, optional connection to eGeez Academy

Behind the grown-up gate. Labelled "Connect to eGeez Academy (optional)", with one line saying the app works fully without it. Nothing is asked of the academy until a grown-up presses Connect. The teacher's class-code sharing above it is unchanged.

### Not connected

![Not connected](app-11-academy-unconnected-grownups.jpg)

### Connect: the code box

![Connect](app-12-academy-connect-code.jpg)

### Wrong code

![Wrong code](app-13-academy-connect-wrong-code.jpg)

### Connected, with Disconnect

![Connected](app-15-academy-connected.jpg)

### Disconnect

![Disconnect](app-17-academy-disconnect-before.jpg)

### After disconnecting

![After disconnecting](app-18-academy-disconnected.jpg)
