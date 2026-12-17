---
'@barpraza/contracts': patch
---

GET and DELETE /staff/auth/device use x-access pub: they read the device cookie, not a staff session.
