---
title: "When the growth is real: the price list for capacity"
description: The database is too small for the traffic, and the only useful answer is a number. Seven rungs from an index to sharding, each with what it buys, what it charges, and where it stops.
date: 2026-11-20
pillar: design
series: 1000x-traffic
part: 2
draft: false
---


Suppose the growth is real. No retry wave to remove, no fan-out to fix, no slow dependency to unblock, no cache that stopped answering, no replica that dropped out and pushed its reads onto the primary. The previous post listed those five ways a database takes traffic it did not earn. This one is about the case where none of them applies: the database is genuinely too small, and the only useful answer is a number.

Two thousand queries are in flight at any instant: 200,000 requests per second, ten milliseconds per query, so 200,000 × 0.01 = 2,000 of them waiting at once. That multiplication is the working assumption carried over from the previous post, which took ten milliseconds as its number. A Postgres default allows a hundred client connections, and the first number does not get smaller on a bigger machine.

The second number is not a wall but a curve. With a hundred connections, what the database can sustain is a hundred divided by how long a query holds one: 100,000 requests per second at a millisecond, 10,000 at ten, 1,000 at a hundred. Even at a millisecond the pool stops at half the target, which is why Figure 1 puts the target above the whole curve.

<figure>
  <img src="/figs/pool-ceiling.svg" alt="The ceiling of a hundred connections: what the pool can sustain against the time one query holds one" width="900" height="420">
  <figcaption>Figure 1. A hundred connections sustain a hundred divided by the time per query. Each tenfold improvement in query time buys tenfold rate, and the target stays outside.</figcaption>
</figure>

The gap closes in seven rungs, each with what it buys, what it charges and where it stops.

A database node does not have one ceiling. It has connections, CPU, disk throughput and the rate at which it can flush, lock waits, and the network. Whichever is lowest is the limit, and it moves as you climb: the rung that fixes connections will show you the disk. That is why the list runs from levers that reduce what the database has to do to levers that let it do more, and ends with the one rung that cannot be undone. Where a rung stops matters more than what it costs, because undoing an irreversible rung means migrating data, not reverting a configuration.

That order is a price list, not a ranking of cleverness. Figure 2 puts the seven rungs into three price bands and shades the one that does not come back.

<figure>
  <img src="/figs/rung-map.svg" alt="Seven rungs in three price bands, with sharding shaded as the one that cannot be undone" width="900" height="320">
  <figcaption>Figure 2. Time, money, structure. Inside a band the order does not matter; sharding is paid for in joins and transactions that leave the database.</figcaption>
</figure>

| Rung | What it buys | What it charges | Where it stops |
| --- | --- | --- | --- |
| Query shape and indexes | Fewer queries per request and less time per query, which are two of the four factors behind the number in flight | An engineer's time, and every index is paid for on writes | When the access pattern is already one lookup per request |
| Cache | Read capacity, by keeping queries from reaching the database at all | A key, a TTL and an invalidation rule, all of which can be wrong | On writes, and on anything that has to be read fresh |
| Connection pool | Nothing. It keeps the queries in flight at a number the database can actually serve | Waiting time, which counts as latency, which triggers the caller's retries | It is a guard against a feedback loop, not a source of capacity |
| Read replicas | Read capacity, in proportion to how many replicas you run | Replication lag, which breaks reading your own write | On any write that has to land |
| Vertical, a larger machine | Every ceiling at once, with no code change | Money, plus a maintenance window, plus the largest machine the provider sells | When the write rate exceeds what one disk can flush |
| Partitioning | Manageability: old data detaches and drops, each partition vacuums on its own, queries skip what they do not need | A schema rule, because the partition key has to be part of the primary key | It does not make one row faster and it does not spread load across machines |
| Sharding | Write capacity beyond one machine | Cross-shard joins, distributed transactions, an almost irreversible routing key | Nothing above it on this list |

Three of those rungs are cheap for the same reason: they are paid for with an engineer's time, and they can be undone in an afternoon. An index buys less time per query, but only for the operators it was built for, which is why `LIKE '%x%'` scans while containment on `jsonb` needs a different index type, and every index is paid for again on each write. A cache buys read capacity by keeping queries away from the database, and it charges something other than latency: a copy of the truth needs an owner, a key and an expiry, and any of the three can be wrong. A pool buys no capacity at all; it keeps the retry loop from closing, because waiting is latency and latency is what a retry is made of.

The next two add supply, and both are paid for in money. Replicas multiply read capacity by the number of replicas and charge the one thing reads cannot buy back: a replica answers with data that is a little old, and a read that has to see its own write goes to the primary, or to a replica after a delay of N seconds.

That sentence is the one I could not produce in early November. On a self-check of forty statements I took two out of six on this block: the order of magnitude came back, and so did "do not let the load reach the database", while the ladder and read-your-writes did not.

A larger machine is the rung a design review is least likely to name, because it answers the question without changing any code: it buys every ceiling at once, for money and a maintenance window. It stops where one disk stops, since a single node flushes writes as fast as that disk can flush them.

Sharding is last because it subtracts. Once a table is split across machines there are no cross-shard joins and no distributed transactions: what used to be one `BEGIN` becomes an outbox of events plus a compensating step per failure, a saga, inside the application, so the application inherits a failure mode the database used to own. The routing key is chosen once, because changing it means moving every row, and it decides which shard a hot customer lands on. One shard that takes most of the writes behaves like a small database, and splitting it again is not something you do on a Tuesday. Rebalancing moves data, and the move costs the same disk the shard is already short of. Reads that need several shards turn into one query per shard.

Which leaves the peak. On the peak the job is to stay up rather than to serve everything: a limit at the edge, a bounded queue instead of an unbounded one, and a decision made before the traffic about which feature degrades first. That is capacity work too, and it is the cheapest thing on the list, because a retry wave that never reaches the database needs no shard to absorb it.

One number comes out of this: requests per second times seconds per request. Everything below it on the list is a price, and the last rung is paid in joins and transactions that do not come back.

Beyond the price list sits changing the store: reads into a search index or an analytics engine, writes into a queue. That is not a rung, because the new store has its own ceiling, its own irreversibility and a problem the old one never had - two truths to reconcile per row. The ladder answers how much capacity the database has, not whether the database is the right place for the work.

