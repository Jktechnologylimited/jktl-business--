# Team structure display retired

The organizational chart is removed from the shared workspace and Owner's Team
page. No sidebar, Team tab, search result or embedded chart exposes it. The chart
component and its obsolete display capability have been removed.

The saved `/admin/team/structure` URL renders no content: signed-out visitors go
to Team sign-in; signed-in visitors return to their role's normal landing page.
The Executive Associate now lands in the existing Support inbox. Authentication,
working roles, permissions, invitations, Owner-only member management and team
payment details retain their existing controls. No database migration is needed.

This removal is held locally until deployment is requested.
