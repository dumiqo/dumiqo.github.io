---
title: "A queue moves work, not the truth"
description: "Moving a write into a queue is cheap: the work moves and the database keeps the only copy of the truth. Splitting services moves the truth itself, so every invariant that used to be a constraint becomes an agreement, paid by people instead of machines."
date: 2026-12-09
pillar: design
series: 1000x-traffic
part: 4
draft: false
---

The previous part ended on the claim that moving the write into a queue is cheaper than dividing ownership. What follows are three designs that move more and more of the write out of the request: an outbox, a saga, and a database per service. The last of them is not a step up the same ladder: by the end, the constraint has turned into an agreement. A queue moves work and leaves one copy of the truth in the database. A service boundary moves the truth itself, and after that every question has as many answers as there are owners.

A write and a publish cannot be made atomic without a distributed transaction spanning both systems, so the seam between a database and a broker is where the first move starts. Commit first, and the publish can fail after the commit: the row stays, the event is lost. Publish first, and the broker can deliver an event about a row that was never committed. The resolution accepts the second failure and refuses the first, which is how at least once (delivery repeats until the consumer acknowledges) enters both of the next two. The pair to that guarantee is a duplicate: at least once means the same message can arrive twice, and the broker will not stop it.

The first rung is an outbox. The write and the intent to publish commit together: the business row and an outbox row go into one local transaction, and a separate publisher reads the outbox, sends what it finds there, and marks each row sent. Neither half can commit alone, and nothing in the request path waits on the broker. What the transaction does not fix is order: events leave in the order the publisher reads them, and nothing makes that order agree with the order the rows changed in.

The guarantee arrives with a hole in it: the publisher can send, then crash before marking, so every event must be safe to process twice. The consumer side of that bargain is an inbox table with a unique key on the message id, written in the same transaction as the business change. Where a repeat is not safe, that bargain gets refused instead. In my assistant, a personal project with one user, the reply is visible to that user, so a repeat reads as a wrong answer and a missing one as silence. The retry is off in the handler that answers a message, and the outbox with its deduplication was never built there.

An outbox moves the ceiling we counted earlier in this series, from the database to the publisher, where it can be counted again. Take a publisher that selects 500 rows every 100 milliseconds: that comes to 5,000 events per second out of one process. The scenario from the first part made 200,000 requests per second, and if one request in ten writes an event, that is 20,000 events per second leaving the same queue. The batch size and the event rate are both assumptions, and changing either one moves the number with it. What stays is that an outbox has a throughput of its own, and that throughput becomes the next thing to size.

A write adds one insert to the same transaction and no network call. What moves is the delay after the commit, and it now has an owner. That delay has two halves, and the first is the polling interval: at 100 milliseconds, every event waits at least that long before it leaves, and the metric that shows this first is the age of the oldest unsent row, not the average queue depth. The depth of the queue behind it and the depth of the dead letter queue (what the publisher could not send) are the same growth seen later.

The second half is what happens to a message after it leaves. A consumer that keeps up processes 20,000 events per second, the same estimate the demand came from, so a backlog of 20,000 is one second of work. It becomes one second of delay only if the inflow pauses while it drains. Where a consumer falls behind, the queue keeps growing rather than sitting at a fixed delay, and no alert on average depth will show it before that queue is long.

My own project carries this delay. A message in the assistant once waited 259,438 milliseconds for a slot, a figure taken from the project's own log and not estimated. The queue that held it lives in memory and is drained on shutdown, so a process that crashes loses whatever sits in it. That is the loss an outbox exists to prevent.

The second rung is a saga, and it starts where the work has to happen in more than one place: the money leaves, the order does not get created. Compensation is not a rollback. It writes a new visible end state, a refund rather than a charge that never happened. Between the two steps the data says the work has started and has not finished, and anyone who reads it then sees that state in the record. Which is why a saga publishes the state while a transaction hides it until commit.

The price here is arithmetic on chosen inputs, like the publisher's. Four steps that each fail once in a thousand transactions leave one minus 0.999 to the fourth power, about 0.4%, of transactions needing a compensation, and 10,000 transactions a day through that model produce around 40 compensations daily. The rates are mine, not measured, and the arithmetic is the whole claim: each compensation is code to write, a case to test and an alert to answer, so the order of magnitude matters more than the exact numbers. Orchestration and choreography are the two ways to run a saga, and neither of them changes the bill.

The third rung is a database per service, and it is sharding by domain paid in a different currency. One database keeps a cross-domain invariant for free: a foreign key refuses the row, and nobody has to remember the rule. Across a boundary the same invariant becomes an agreement, which in practice means one saga, one test for the compensation and one alert for the day the two sides disagree. Take five domains, each with its own database and a shared reference to the customer, and the shared reference gives up to five times four divided by two, so ten pairs to reconcile. Figure 1 puts the three moves side by side.

What I cannot count is the rest of the bill, because I have never worked on a system that was actually split. That part is paid by people rather than by machines: the constraint I used to get for free needs an agreement that someone now keeps. Where two domains share no invariant, the boundary is cheaper than a queue, because there is nothing left to reconcile.

<figure>
  <img src="/figs/what-moves.svg" alt="Three things side by side, a row, work and the truth: what moves, who answers and what it costs. Rows and work keep one answer per question and are paid for in sharding and in delay; ownership gives every owner its own answer and is paid for in an agreement." width="900" height="300">
  <figcaption>Figure 1. Three things can move, and only the last one moves the truth. Rows move inside one database, work moves into a queue, and ownership moves across a boundary; the first two keep one answer per question, the third keeps one answer per owner.</figcaption>
</figure>

I ran a queue and none of the ways to keep its work. The bridge between my server and my node writes envelopes into a file, waits for an acknowledgement, deduplicates on both sides, and sends no more than one envelope a minute. The commit exists, the code does not.

The three rungs are not steps of one ladder. The rule that survives all three: as long as work can be moved, leave the truth alone. Past that, the constraint becomes an agreement, and the first bill is ten pairs of boundaries where one foreign key used to be.
