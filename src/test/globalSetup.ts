/**
 * Runs the tests in a time zone west of UTC. A date-only string such as "2026-03-01"
 * parsed as UTC would then show as the previous day, which the due-date test relies on.
 */
export default function setup() {
  process.env.TZ = 'America/Los_Angeles'
}
