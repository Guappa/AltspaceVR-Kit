# Find the first broken link

Compare one failing input with a working one. Record the last step that matched and the first that
differed. If a step wasn't observed, mark it unknown. Inspect before rewiring.

## When the catalogue lists a port but leaves blanks

Treat **declaration**, **value type** and **default** as separate questions. An empty list of unparsed
declarations doesn't tell you whether the catalogue resolved types or defaults. A listed input with
both fields blank is a known input with two open questions, not a missing port.

1. Match the configured unit's full type, package, chosen overload and argument list. For each end of
   the wire record the unit, direction, control or value, and exact key. Preserve case, spaces and
   punctuation. A hidden label or shortened report isn't evidence of an empty key.
2. Check the installed unit's [port definitions](https://docs.unity3d.com/Packages/com.unity.visualscripting@1.9/manual/vs-create-custom-node-add-ports.html),
   including base classes and helpers. If an overload infers a type from a default expression, keep the
   expression and mark the type inferred until checked against the configured port. Compare the type
   used to read the input too. Record catalogue and installed findings separately.
3. Check what the saved instance supplies: a wire, an override or a fallback. Distinguish no default
   from an unknown default and from an explicit zero, false or null. Trace what the consumer actually
   reads. If the evidence stops at a declaration, don't fill the blanks or reconnect by label.

## Check the disputed wire

| Observation | Check next |
| --- | --- |
| Two nodes have the same name | Follow the producer to the receiving code or compare a working listener. Check which instance ran, how often and with which arguments. |
| A branch never changes | Compare the input wire, saved value and observed value. Use distinct test values so swaps and fallbacks show up. |
| A value looks right but nothing happens | Follow control to the action separately. Check each exit's meaning: continuing doesn't prove success. Don't add a control wire to a value-only unit. |
| A write runs but the next read is stale | Compare scope, owner and initialization on both routes. Look for another writer or a cached result. |
| A wire crosses a subgraph | Trace caller input to child entry, through the internal wires, then from child exit to caller output and consumer. Recheck all callers after an interface change. |
| A group looks disconnected | Look for another entry, a later read or an outside caller before declaring it unused. Leave it intact during unrelated repairs. |
| A wait works from one branch only | Compare each starting event's coroutine setting. Count starts, cancellations and resumptions for each route. |

## Check repeated work

For the same sequence on the [same device](../measure-performance/SKILL.md), count starts, completions
and expensive reads while idle, active and hidden. Several outgoing wires don't tell you which consumers
ran together. Before caching a value, change its source between presses and check the next read. Before
replacing polling, test initial state, a change while inactive and reactivation. Verify there is still
a way to restart the work and that restarting doesn't leave two loops running.
