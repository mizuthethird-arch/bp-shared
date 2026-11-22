---
"@barpraza/service-kit": patch
---

createBroker no longer declares the exchanges unless `declareExchanges: true` is passed, because a service user may not configure them; rabbitmq/definitions.json creates them.
