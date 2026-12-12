# Combinatorial concepts with parts and relations

Design proposal, November 17, 2026. TREE is the first example. The [primitive attention design](../primitive-concept-architecture.md) supplies observed block and fluid evidence.

## Evidence, structure, and labels

A primitive reports evidence for a block or fluid identity, such as LOG. A part role binds a group of observations to a position in an object, such as the vertical base of one particular tree. A relation measures how two bound parts are arranged. A composite scores the arrangement and returns the parts and cells that supported it. A label gives a stable structure or role a human-facing name.

The role can participate in recognition with an internal ID such as `base`. When a grounded annotation later names it “trunk,” record the alias against that role in the TREE template. The same block identity can be the trunk of one instance, a branch of another, or a piece of a fence. Labeling the TREE base does not rename every LOG observation.

## TREE template

| Element | Initial definition |
| --- | --- |
| Primitive dependencies | Request LOG and LEAVES through existing attention, using the current existence channels. Consume the supporting cells for each. |
| `base` role | A group of observed LOG cells with vertical extent and small horizontal spread. |
| `upper` role | A nearby group of observed LEAVES cells with lateral spread. |
| Relations | `above(upper, base)` uses world elevation. `near(base, upper)` uses separation between their observed cells. Allow some horizontal offset. |
| Optional evidence | Observed ground support below the base can strengthen the interpretation. |
| Output | An instance ID, frame age and coverage, recognition support, role bindings, relation evidence, and supporting cells for each role. |

The initial evaluator proposes a bounded number of plausible pairs from the current observed field. It scores each pair separately with three terms: base support, upper support, and the strength of their spatial relationship. A verified compatible pair can receive strong support. One visible part gives partial support. Separate groups or a demonstrably incompatible arrangement cannot receive the pair bonus. For sparse or occluded regions, a missing observation stays unknown. The monitor can show the missing role and point to the cells that were actually observed.

Bind in the observed world coordinates supplied by the ray hits. The screen grid shows where the evidence appeared in this view. World height distinguishes “above” from something that merely looks higher on the screen because Andy tilted his head. Use simple bounded scores and deduplicated cells. Tune thresholds after comparing recorded examples.

The concept bar can display the strongest current TREE score. The concept monitor can list multiple competing TREE instances and show their role bindings. Navigation can continue to consume its existing TREE/CLOSE/OFF path during comparison. Proximity and arrival are separate from the new recognition score.

## Attention and later naming

One TREE request uses the existing shared LOG and LEAVES bindings. Multiple candidate instances reuse their evidence within the frame. Bound composite work separately by capping role candidates and tested pairs. A template can exist in the catalog while its scorer is idle, and relation scoring can run when the template is requested.

For the first naming experiment, show a high-support TREE instance and let an operator mark a group of contributing cells. Store the named role, example, and opposing examples under a stable role ID. A repeatable pattern across trees is a candidate for reuse as a named feature. A whole-object label alone cannot determine which intermediate group should receive a specific part name. The first experiment uses explicit role geometry and annotations, with learning a detector or its weights as a separate experiment.

## Extension

Templates can accept typed inputs such as a block/fluid group, a spatial region, a composite instance, or a bounded geometric measurement. Reusable relations should have clear arguments and a coordinate frame. FOREST can operate on distinct TREE instances and spacing or density. RIVER would use WATER observations plus continuity and elongation, with sparse views yielding partial evidence. SURFACE is a condition over a region and can combine ground, sky/canopy, and enclosure evidence without requiring object parts.

## First comparison

| Fixture | Expected result |
| --- | --- |
| Vertical logs with an upper leaf cluster | Strong support from compatible parts |
| Same log and leaf counts, split across the scene | No strong TREE assembled from the separate groups |
| Same counts with leaves beneath logs | Lower support owing to incompatible vertical arrangement |
| Trunk occluded by leaves | Partial foliage evidence with the base marked unknown |
| Two nearby trees | Two candidate instances where observed geometry supports them |
| Rename `base` to “trunk” | Same candidate evidence and scores |

Run the structure on recorded BODY frames alongside the existing score before changing consumers. Hold primitive evidence constant where possible to isolate the value of relations. Andy's present whole-view TREE activation uses additive LOG and LEAVES terms. The parallel spatial field already clusters nearby supporting hits but does not require an explicit base–upper relation.

## Research basis

- Task-trained hierarchical visual models can produce useful intermediate representations with supervision at the output. [Yamins et al., 2014](https://pmc.ncbi.nlm.nih.gov/articles/PMC4060707/)
- Some macaque inferotemporal responses depend on the arrangement of object parts. In another experiment, responses to spatially separate parts combined approximately linearly. These support testing both local and relational cues. [Yamane et al., 2006](https://pubmed.ncbi.nlm.nih.gov/16943310/), [Sripati and Olson, 2010](https://pmc.ncbi.nlm.nih.gov/articles/PMC2931803/)
- Recurrent models fit the time course of human visual representations better than the tested feedforward alternatives. [Kietzmann et al., 2019](https://pubmed.ncbi.nlm.nih.gov/31591217/)
- Visual categorization develops in infancy. In word learning experiments, children were more likely to assign a novel word to a part when the whole object already had a familiar name. These findings support separating structure from the acquisition of its name. [Spriet et al., 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC8872728/), [Markman and Wachtel, 1988](https://pubmed.ncbi.nlm.nih.gov/3365937/)
