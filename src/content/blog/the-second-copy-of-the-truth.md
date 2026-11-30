---
title: "The second copy of the truth: what caching and read models actually cost"
description: A cache or a read model does not make the database faster. It adds a second copy of the truth, and the four kinds of copy differ in lag, in invalidation, and in what can correct them.
date: 2026-11-26
pillar: design
series: 1000x-traffic
part: 3
draft: false
---

The previous part ended on a claim it did not unpack: changing the store - reads into a search index, writes into a queue - is not a rung on the ladder that runs from an index to sharding, because a new store brings its own ceiling, its own irreversibility, and two truths to reconcile per row. A cache is the same shape at a lower price.

What a cache buys is latency and throughput. What it charges is freshness, plus a second store that fails on its own schedule. A read from a cache reports the value as it stood when the key was written, so it says nothing about the database now. The copy is allowed to be wrong; the open question is how wrong, and for how long.

Whether the copy is worth its price comes down to three numbers. At a ninety percent hit rate, the source sees a tenth of the traffic. A cache whose misses cost as much as its hits has bought nothing, so the miss penalty is what the copy charges for being wrong. The third number is the working set. When it does not fit in memory, the cache turns into a lottery over which keys get evicted, and the hit rate that matters is the one after warm-up, in the peak hour.

We take the scenario from the previous part as working assumptions rather than measurements: 200,000 requests per second, ten milliseconds per query, a pool of a hundred connections. At ninety percent hit rate, a tenth of that traffic reaches the database, which is twenty thousand requests per second. The pool sustains a hundred connections divided by ten milliseconds, which is ten thousand. Together the two numbers say something unwelcome: an ordinary cache buys a factor of ten, and the best case still leaves the database twice over its ceiling. A factor is not a ceiling, which is why the price list does not end at the second rung.

The cheapest copy is the one at the edge, an HTTP cache or a CDN. Its key is the URL, and that is the whole saving: invalidation happens to an address, not to a row, so nothing has to be tracked per record. It charges the TTL of the protocol and a version in the asset name, and it stops where the answer stops depending on the address. A page that differs per user is not cached at the edge, or it is cached wrongly.

The copy next to the application charges more, because it has a key, a TTL and an invalidation rule, and all three can be wrong. A TTL is insurance, not invalidation. A key that lives only on a TTL serves data up to that TTL old: five seconds at 200,000 requests per second is a million responses built on a value that may be five seconds behind. For a catalogue that is fine. For a balance it is a bug with a TTL attached.

Three things go wrong between the copy and the truth. A reader misses and goes to the database; a writer updates the database and deletes the key; the reader then stores the value it read before the update, and that value lives until the TTL runs out. A user saves a form and sees the old value, because the copy has not caught up with the write. A hot key expires and a thousand requests go to the database at once, which is a stampede rather than a miss. Each has a repair: a version inside the key, reading your own write from the source, a single flight on refresh where one request reloads the key and the rest wait. Each repair is a rule the application now has to keep.

The failure that matters is the copy going missing rather than the copy running slow. When it disappears, 200,000 requests per second arrive at a node whose ceiling was computed in the previous part, twenty times over. That is step one of the first part arriving as an incident instead of as an argument. If the system does not work after the cache restarts, it was not a cache: it was a second store, and it has to be paid for and operated like one.

The third copy is a read model: a table shaped for one question, built from the write path rather than written by hand. It is written either inside the same transaction as the write, or through an outbox - a row inserted in that transaction and published to a queue afterwards. The criterion for choosing between them is a single question, whether the reader has to see its own write. The same transaction buys freshness and charges locks and write latency. The outbox buys independence and charges lag, and it delivers at least once, so the consumer has to be idempotent - able to see the same message twice and change nothing the second time - or the lag turns into duplicates.

That half I have done by hand: an inbox table with a unique key on the message id, written in the same transaction as the business change, so a repeat collides instead of applying twice. The publisher half - the outbox row, whatever reads it, and the choice between polling that table and tailing the write-ahead log - is knowledge, not something I ran. And splitting the model in two does not require events as the source of truth: that is CQRS without event sourcing, one table for writes and one for reads, and it is cheaper than keeping a log of events, because there is no event schema to version and nothing to replay when a projection is rebuilt from scratch.

The fourth copy is the search index or the analytics store, and it is the only one where the schema and the query language both change: its own schema, its own lag, its own way of being wrong in a query. It has one property the cache lacks: it can be rebuilt by replaying the source, which is what lets a new question get a new table without touching the write path. It also has a gap the cache does not have, because nothing in it expires: a cache key heals by running out of time, and the next read is correct by construction, while a projection with a bug stays wrong until someone replays it or compares it with the source. A copy that does not heal on its own needs a version to check or a reconciliation to run, and without either the reader becomes the reconciliation.

<figure>
  <img src="/figs/copies-of-truth.svg" alt="One question and four answerers: edge cache, application cache, projection and search index, each with its lag, its invalidation and what it takes to correct it" width="900" height="360">
  <figcaption>Figure 1. One question, four answerers. The lag is how old a wrong answer can be, and the last column is what has to exist for the copy to be corrected at all.</figcaption>
</figure>

All four rungs are the same pattern, and each one adds a second ceiling, a second truth and a second failure: the copy at the edge fails by serving an address that no longer means what it did, the copy next to the application fails by not being there, the projection fails by lagging, and the index fails by answering a slightly different question with full confidence. None of them accelerates the database, and each moves the capacity question to a place where two systems answer it, at a price that rises with every rung.

The next part goes the other way: moving the write into a queue is cheaper than dividing ownership, because a queue carries work and a boundary carries the truth.
