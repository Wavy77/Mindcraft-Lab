window.MINDCRAFT_STATIC_SNAPSHOT = {
  "generatedAt": "2026-06-02T22:26:03.106Z",
  "botsDir": "/Users/wavy/Documents/Internshit/Mindcraft/mindcraft-develop/bots",
  "totals": {
    "agents": 1,
    "chains": 22,
    "memoryUnits": 110
  },
  "agents": [
    {
      "name": "andy",
      "summary": "",
      "turnCount": 1,
      "lastSender": null,
      "chainCount": 22,
      "memoryUnitCount": 110,
      "instructionCount": 27,
      "semanticConceptCount": 0,
      "maxDepth": 19,
      "nodes": [
        {
          "id": "agent:andy:instruction:seed-wooden-sword-v1",
          "type": "instruction",
          "label": "craft a wooden sword and give it to me",
          "originalLabel": "craft a wooden sword and give it to me",
          "name": "craft a wooden sword and give it to me",
          "detail": "craft a wooden sword and give it to me",
          "instructionName": "craft a wooden sword and give it to me",
          "goalName": "craft a wooden sword and give it to me",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "seed-wooden-sword-v1"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:unit:48acaa32aa3b"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:unit:48acaa32aa3b",
          "redEdgeTarget": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "visualFamilyKey": "instruction:seed-wooden-sword-v1",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:seed-wooden-sword-v1:failure",
            "agent:andy:unit:48acaa32aa3b"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "seed-wooden-sword-v1"
          ],
          "depths": [
            8
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [],
          "lastDecodedReason": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:seed-wooden-sword-v1",
            "agent:andy:unit:48acaa32aa3b",
            "agent:andy:unit:3429ed64733a",
            "agent:andy:unit:6fbddb5b74b9",
            "agent:andy:unit:4b6944cf0bf2",
            "agent:andy:unit:e51e58097e37",
            "agent:andy:unit:383caee3c405",
            "agent:andy:unit:ca29767dacde"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 8,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:48acaa32aa3b",
          "type": "memory-unit",
          "label": "search oak log",
          "originalLabel": "search oak log",
          "name": "search oak log",
          "detail": "Search for oak log within 511 blocks.",
          "rawCommand": "!searchForBlock(\"oak_log\", 511)",
          "category": "search",
          "activationCount": 4,
          "chainIds": [
            "seed-wooden-sword-v1",
            "task-1775236557331",
            "task-iron-sword-v1",
            "task-water-bucket-v1"
          ],
          "depths": [
            1,
            1,
            1,
            1
          ],
          "feedback": "Curated seed step from the wooden-sword task memory.",
          "executable": true,
          "executableCommands": [
            "!searchForBlock(\"oak_log\", 511)"
          ],
          "skills": [
            {
              "command": "searchForBlock",
              "args": [
                "oak_log",
                511
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "Command feedback must complete without failure markers.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            1
          ],
          "failureCondition": "Fire red dotted edge if command feedback fails.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "search:48acaa32aa3b",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:instruction:seed-wooden-sword-v1",
            "agent:andy:instruction:task-1775236557331",
            "agent:andy:instruction:task-iron-sword-v1",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:manual-chunk-crafting_table-1f06262c"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:seed-wooden-sword-v1:failure",
            "agent:andy:unit:3429ed64733a",
            "agent:andy:chain-node:task-1775236557331:failure",
            "agent:andy:unit:f275c077278c",
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:unit:baad47443670",
            "agent:andy:chain-node:task-water-bucket-v1:failure",
            "agent:andy:unit:4dcbba1314e9"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "visualPosition": {
            "x": 457.6738616043184,
            "y": 486.6945983917791
          },
          "editorEdited": true,
          "depth": 1,
          "sharedAcrossChains": 4
        },
        {
          "id": "agent:andy:unit:3429ed64733a",
          "type": "memory-unit",
          "label": "collect oak log x3",
          "originalLabel": "collect oak log x3",
          "name": "collect oak log x3",
          "detail": "Collect 3 oak log.",
          "rawCommand": "!collectBlocks(\"oak_log\", 3)",
          "category": "collect",
          "activationCount": 1,
          "chainIds": [
            "seed-wooden-sword-v1"
          ],
          "depths": [
            2
          ],
          "feedback": "Curated seed step from the wooden-sword task memory.",
          "executable": true,
          "executableCommands": [
            "!collectBlocks(\"oak_log\", 3)"
          ],
          "skills": [
            {
              "command": "collectBlocks",
              "args": [
                "oak_log",
                3
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory oak_log gained >= 3",
          "repeatCondition": "inventory progress increased but target is not reached",
          "repairCondition": "searchForBlock(\"oak_log\") again, reposition, then retry collect x1",
          "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "failureRepairStrategy": "searchForBlock(\"oak_log\") again, reposition, then retry collect x1",
          "macro": {
            "type": "collect",
            "item": "oak_log",
            "blockToBreak": "oak_log",
            "block_to_break": "oak_log",
            "verifyItem": "oak_log",
            "verify_item": "oak_log",
            "inventoryItemToVerify": "oak_log",
            "targetCount": 3,
            "target_count": 3,
            "successMode": "gain",
            "pureActionCommand": "!collectBlocks(\"oak_log\", 1)",
            "pure_command": "!collectBlocks(\"oak_log\", 1)",
            "numericalLabel": "3",
            "verifierLabel": "inventory oak_log increased",
            "successCondition": "inventory oak_log gained >= 3",
            "repeatCondition": "inventory progress increased but target is not reached",
            "repairCondition": "searchForBlock(\"oak_log\") again, reposition, then retry collect x1",
            "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
            "normalizedVisualLabel": "collect oak log",
            "visualFamilyKey": "collect:oak_log",
            "displayQuantity": "x3",
            "currentCounter": null
          },
          "itemName": "oak_log",
          "blockToBreak": "oak_log",
          "verifyItem": "oak_log",
          "targetCount": 3,
          "currentCounter": null,
          "pureActionCommand": "!collectBlocks(\"oak_log\", 1)",
          "sourceActionIndices": [
            2
          ],
          "failureCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "normalizedVisualLabel": "collect oak log",
          "visualFamilyKey": "collect:oak_log",
          "displayQuantity": "x3",
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:48acaa32aa3b"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:seed-wooden-sword-v1:failure",
            "agent:andy:unit:6fbddb5b74b9"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "visualPosition": {
            "x": 590.4268059114883,
            "y": 337.2176553096432
          },
          "editorEdited": true,
          "expandsTo": [],
          "depth": 2,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:6fbddb5b74b9",
          "type": "memory-unit",
          "label": "craft oak planks x2",
          "originalLabel": "craft oak planks x2",
          "name": "craft oak planks x2",
          "detail": "Craft 2 oak planks.",
          "rawCommand": "!craftRecipe(\"oak_planks\", 2)",
          "category": "craft",
          "activationCount": 1,
          "chainIds": [
            "seed-wooden-sword-v1"
          ],
          "depths": [
            3
          ],
          "feedback": "Curated seed step from the wooden-sword task memory.",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"oak_planks\", 2)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "oak_planks",
                2
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory oak_planks increased by 2 or contains at least 2",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            3
          ],
          "failureCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:6fbddb5b74b9",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:3429ed64733a"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:seed-wooden-sword-v1:failure",
            "agent:andy:unit:4b6944cf0bf2"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "visualPosition": {
            "x": 904.0140920290721,
            "y": 333.617341945134
          },
          "editorEdited": true,
          "expandsTo": [],
          "depth": 3,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:4b6944cf0bf2",
          "type": "memory-unit",
          "label": "craft crafting table x1",
          "originalLabel": "craft crafting table x1",
          "name": "craft crafting table x1",
          "detail": "Craft 1 crafting table.",
          "rawCommand": "!craftRecipe(\"crafting_table\", 1)",
          "category": "craft",
          "activationCount": 4,
          "chainIds": [
            "seed-wooden-sword-v1",
            "task-1775236557331",
            "task-iron-sword-v1",
            "task-water-bucket-v1"
          ],
          "depths": [
            4,
            4,
            4,
            4
          ],
          "feedback": "Curated seed step from the wooden-sword task memory.",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"crafting_table\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "crafting_table",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory crafting_table increased by 1 or contains at least 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            4
          ],
          "failureCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:4b6944cf0bf2",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:6fbddb5b74b9",
            "agent:andy:unit:4dcbba1314e9",
            "agent:andy:unit:bd7c7474e149"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:seed-wooden-sword-v1:failure",
            "agent:andy:unit:e51e58097e37",
            "agent:andy:chain-node:task-1775236557331:failure",
            "agent:andy:unit:5f84250255ff",
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:chain-node:task-water-bucket-v1:failure"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "visualPosition": {
            "x": 1073.6002428745667,
            "y": 498.9722224483323
          },
          "editorEdited": true,
          "depth": 4,
          "sharedAcrossChains": 4
        },
        {
          "id": "agent:andy:unit:e51e58097e37",
          "type": "memory-unit",
          "label": "craft stick x1",
          "originalLabel": "craft stick x1",
          "name": "craft stick x1",
          "detail": "Craft 1 stick.",
          "rawCommand": "!craftRecipe(\"stick\", 1)",
          "category": "craft",
          "activationCount": 2,
          "chainIds": [
            "seed-wooden-sword-v1",
            "task-water-bucket-v1"
          ],
          "depths": [
            5,
            5
          ],
          "feedback": "Curated seed step from the wooden-sword task memory.",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"stick\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "stick",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory stick increased by 1 or contains at least 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            5
          ],
          "failureCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:e51e58097e37",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:4b6944cf0bf2"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:seed-wooden-sword-v1:failure",
            "agent:andy:unit:383caee3c405",
            "agent:andy:chain-node:task-water-bucket-v1:failure",
            "agent:andy:unit:1a710462ac3d"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 5,
          "sharedAcrossChains": 2
        },
        {
          "id": "agent:andy:unit:383caee3c405",
          "type": "memory-unit",
          "label": "craft wooden sword x1",
          "originalLabel": "craft wooden sword x1",
          "name": "craft wooden sword x1",
          "detail": "Craft 1 wooden sword.",
          "rawCommand": "!craftRecipe(\"wooden_sword\", 1)",
          "category": "craft",
          "activationCount": 1,
          "chainIds": [
            "seed-wooden-sword-v1"
          ],
          "depths": [
            6
          ],
          "feedback": "Curated seed step from the wooden-sword task memory.",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"wooden_sword\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "wooden_sword",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory wooden_sword increased by 1 or contains at least 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            6
          ],
          "failureCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:383caee3c405",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:e51e58097e37"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:seed-wooden-sword-v1:failure",
            "agent:andy:unit:ca29767dacde",
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 6,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:ca29767dacde",
          "type": "memory-unit",
          "label": "give wooden sword x1",
          "originalLabel": "give wooden sword x1",
          "name": "give wooden sword x1",
          "detail": "Deliver 1 wooden sword to current requester.",
          "rawCommand": "!givePlayer(\"<current_sender>\", \"wooden_sword\", 1)",
          "category": "handoff",
          "activationCount": 1,
          "chainIds": [
            "seed-wooden-sword-v1"
          ],
          "depths": [
            7
          ],
          "feedback": "Curated seed step from the wooden-sword task memory.",
          "executable": true,
          "executableCommands": [
            "!givePlayer(\"<current_sender>\", \"wooden_sword\", 1)"
          ],
          "skills": [
            {
              "command": "givePlayer",
              "args": [
                "<current_sender>",
                "wooden_sword",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "Command feedback must complete without failure markers.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            7
          ],
          "failureCondition": "Fire red dotted edge if command feedback fails.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "handoff:ca29767dacde",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:383caee3c405"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:seed-wooden-sword-v1:failure"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 7,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:task-1775236557331",
          "type": "instruction",
          "label": "get me a stone axe",
          "originalLabel": "get me a stone axe",
          "name": "get me a stone axe",
          "detail": "get me a stone axe",
          "instructionName": "get me a stone axe",
          "goalName": "get me a stone axe",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "task-1775236557331"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:unit:48acaa32aa3b"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:unit:48acaa32aa3b",
          "redEdgeTarget": "agent:andy:chain-node:task-1775236557331:failure",
          "visualFamilyKey": "instruction:task-1775236557331",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:task-1775236557331:failure",
            "agent:andy:unit:48acaa32aa3b"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-1775236557331:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "task-1775236557331"
          ],
          "depths": [
            12
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [],
          "lastDecodedReason": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:task-1775236557331",
            "agent:andy:unit:48acaa32aa3b",
            "agent:andy:unit:f275c077278c",
            "agent:andy:unit:4dcbba1314e9",
            "agent:andy:unit:4b6944cf0bf2",
            "agent:andy:unit:5f84250255ff",
            "agent:andy:unit:1a710462ac3d",
            "agent:andy:unit:db8d2165dc07",
            "agent:andy:unit:42decf3ba8a1",
            "agent:andy:unit:12c311b2c6ae",
            "agent:andy:unit:96c8898d4e44",
            "agent:andy:unit:805ae9d3b190"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "visualPosition": {
            "x": 89.34394141985922,
            "y": 667.3463576744343
          },
          "editorEdited": true,
          "expandsTo": [],
          "depth": 12,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:f275c077278c",
          "type": "memory-unit",
          "label": "collect oak log x4",
          "originalLabel": "collect oak log x4",
          "name": "collect oak log x4",
          "detail": "Collect 4 oak log.",
          "rawCommand": "!collectBlocks(\"oak_log\", 4)",
          "category": "collect",
          "activationCount": 2,
          "chainIds": [
            "task-1775236557331",
            "task-water-bucket-v1"
          ],
          "depths": [
            2,
            2
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!collectBlocks(\"oak_log\", 4)"
          ],
          "skills": [
            {
              "command": "collectBlocks",
              "args": [
                "oak_log",
                4
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory oak_log gained >= 4",
          "repeatCondition": "inventory progress increased but target is not reached",
          "repairCondition": "searchForBlock(\"oak_log\") again, reposition, then retry collect x1",
          "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "failureRepairStrategy": "searchForBlock(\"oak_log\") again, reposition, then retry collect x1",
          "macro": {
            "type": "collect",
            "item": "oak_log",
            "blockToBreak": "oak_log",
            "block_to_break": "oak_log",
            "verifyItem": "oak_log",
            "verify_item": "oak_log",
            "inventoryItemToVerify": "oak_log",
            "targetCount": 4,
            "target_count": 4,
            "successMode": "gain",
            "pureActionCommand": "!collectBlocks(\"oak_log\", 1)",
            "pure_command": "!collectBlocks(\"oak_log\", 1)",
            "numericalLabel": "4",
            "verifierLabel": "inventory oak_log increased",
            "successCondition": "inventory oak_log gained >= 4",
            "repeatCondition": "inventory progress increased but target is not reached",
            "repairCondition": "searchForBlock(\"oak_log\") again, reposition, then retry collect x1",
            "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
            "normalizedVisualLabel": "collect oak log",
            "visualFamilyKey": "collect:oak_log",
            "displayQuantity": "x4",
            "currentCounter": null
          },
          "itemName": "oak_log",
          "blockToBreak": "oak_log",
          "verifyItem": "oak_log",
          "targetCount": 4,
          "currentCounter": null,
          "pureActionCommand": "!collectBlocks(\"oak_log\", 1)",
          "sourceActionIndices": [
            2
          ],
          "failureCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-1775236557331:failure",
          "normalizedVisualLabel": "collect oak log",
          "visualFamilyKey": "collect:oak_log",
          "displayQuantity": "x4",
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:48acaa32aa3b"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-1775236557331:failure",
            "agent:andy:unit:4dcbba1314e9",
            "agent:andy:chain-node:task-water-bucket-v1:failure"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "visualPosition": {
            "x": 668.1824216122475,
            "y": 461.9950598545089
          },
          "editorEdited": true,
          "depth": 2,
          "sharedAcrossChains": 2
        },
        {
          "id": "agent:andy:unit:4dcbba1314e9",
          "type": "memory-unit",
          "label": "craft oak planks x4",
          "originalLabel": "craft oak planks x4",
          "name": "craft oak planks x4",
          "detail": "Craft 4 oak planks.",
          "rawCommand": "!craftRecipe(\"oak_planks\", 4)",
          "category": "craft",
          "activationCount": 2,
          "chainIds": [
            "task-1775236557331",
            "task-water-bucket-v1"
          ],
          "depths": [
            3,
            3
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"oak_planks\", 4)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "oak_planks",
                4
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory oak_planks increased by 4 or contains at least 4",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            3
          ],
          "failureCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-1775236557331:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:4dcbba1314e9",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:f275c077278c",
            "agent:andy:unit:48acaa32aa3b"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-1775236557331:failure",
            "agent:andy:unit:4b6944cf0bf2",
            "agent:andy:chain-node:task-water-bucket-v1:failure"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "visualPosition": {
            "x": 889.9018764537407,
            "y": 462.492028991018
          },
          "editorEdited": true,
          "depth": 3,
          "sharedAcrossChains": 2
        },
        {
          "id": "agent:andy:unit:5f84250255ff",
          "type": "memory-unit",
          "label": "craft stick x2",
          "originalLabel": "craft stick x2",
          "name": "craft stick x2",
          "detail": "Craft 2 stick.",
          "rawCommand": "!craftRecipe(\"stick\", 2)",
          "category": "craft",
          "activationCount": 2,
          "chainIds": [
            "task-1775236557331",
            "task-iron-sword-v1"
          ],
          "depths": [
            5,
            5
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"stick\", 2)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "stick",
                2
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory stick increased by 2 or contains at least 2",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            5
          ],
          "failureCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-1775236557331:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:5f84250255ff",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:4b6944cf0bf2"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-1775236557331:failure",
            "agent:andy:unit:1a710462ac3d",
            "agent:andy:chain-node:task-iron-sword-v1:failure"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 5,
          "sharedAcrossChains": 2
        },
        {
          "id": "agent:andy:unit:1a710462ac3d",
          "type": "memory-unit",
          "label": "craft wooden pickaxe x1",
          "originalLabel": "craft wooden pickaxe x1",
          "name": "craft wooden pickaxe x1",
          "detail": "Craft 1 wooden pickaxe.",
          "rawCommand": "!craftRecipe(\"wooden_pickaxe\", 1)",
          "category": "craft",
          "activationCount": 3,
          "chainIds": [
            "task-1775236557331",
            "task-iron-sword-v1",
            "task-water-bucket-v1"
          ],
          "depths": [
            6,
            6,
            6
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"wooden_pickaxe\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "wooden_pickaxe",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory wooden_pickaxe increased by 1 or contains at least 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            6
          ],
          "failureCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-1775236557331:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:1a710462ac3d",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:5f84250255ff",
            "agent:andy:unit:e51e58097e37"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-1775236557331:failure",
            "agent:andy:unit:db8d2165dc07",
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:chain-node:task-water-bucket-v1:failure",
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 6,
          "sharedAcrossChains": 3
        },
        {
          "id": "agent:andy:unit:db8d2165dc07",
          "type": "memory-unit",
          "label": "search stone",
          "originalLabel": "search stone",
          "name": "search stone",
          "detail": "Search for stone within 511 blocks.",
          "rawCommand": "!searchForBlock(\"stone\", 511)",
          "category": "search",
          "activationCount": 3,
          "chainIds": [
            "task-1775236557331",
            "task-iron-sword-v1",
            "task-water-bucket-v1"
          ],
          "depths": [
            7,
            7,
            7
          ],
          "feedback": "Action output:\nFound stone at (-28, 101, 17). Navigating...\nFound non-destructive path.\nYou have reached at -28, 101, 17.\n",
          "executable": true,
          "executableCommands": [
            "!searchForBlock(\"stone\", 511)"
          ],
          "skills": [
            {
              "command": "searchForBlock",
              "args": [
                "stone",
                511
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "Command feedback must complete without failure markers.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            7
          ],
          "failureCondition": "Fire red dotted edge if command feedback fails.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-1775236557331:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "search:db8d2165dc07",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:1a710462ac3d"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-1775236557331:failure",
            "agent:andy:unit:42decf3ba8a1",
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:chain-node:task-water-bucket-v1:failure"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 7,
          "sharedAcrossChains": 3
        },
        {
          "id": "agent:andy:unit:42decf3ba8a1",
          "type": "memory-unit",
          "label": "collect stone x3",
          "originalLabel": "collect stone x3",
          "name": "collect stone x3",
          "detail": "Collect 3 stone.",
          "rawCommand": "!collectBlocks(\"stone\", 3)",
          "category": "collect",
          "activationCount": 3,
          "chainIds": [
            "task-1775236557331",
            "task-iron-sword-v1",
            "task-water-bucket-v1"
          ],
          "depths": [
            8,
            8,
            8
          ],
          "feedback": "Action output:\nCollected 3 stone.\n",
          "executable": true,
          "executableCommands": [
            "!collectBlocks(\"stone\", 3)"
          ],
          "skills": [
            {
              "command": "collectBlocks",
              "args": [
                "stone",
                3
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory cobblestone gained >= 3",
          "repeatCondition": "inventory progress increased but target is not reached",
          "repairCondition": "searchForBlock(\"stone\") again, reposition, then retry collect x1",
          "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "failureRepairStrategy": "searchForBlock(\"stone\") again, reposition, then retry collect x1",
          "macro": {
            "type": "collect",
            "item": "stone",
            "blockToBreak": "stone",
            "block_to_break": "stone",
            "verifyItem": "cobblestone",
            "verify_item": "cobblestone",
            "inventoryItemToVerify": "cobblestone",
            "targetCount": 3,
            "target_count": 3,
            "successMode": "gain",
            "pureActionCommand": "!collectBlocks(\"stone\", 1)",
            "pure_command": "!collectBlocks(\"stone\", 1)",
            "numericalLabel": "3",
            "verifierLabel": "inventory cobblestone increased",
            "successCondition": "inventory cobblestone gained >= 3",
            "repeatCondition": "inventory progress increased but target is not reached",
            "repairCondition": "searchForBlock(\"stone\") again, reposition, then retry collect x1",
            "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
            "normalizedVisualLabel": "collect stone",
            "visualFamilyKey": "collect:stone",
            "displayQuantity": "x3",
            "currentCounter": null
          },
          "itemName": "cobblestone",
          "blockToBreak": "stone",
          "verifyItem": "cobblestone",
          "targetCount": 3,
          "currentCounter": null,
          "pureActionCommand": "!collectBlocks(\"stone\", 1)",
          "sourceActionIndices": [
            8
          ],
          "failureCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-1775236557331:failure",
          "normalizedVisualLabel": "collect stone",
          "visualFamilyKey": "collect:stone",
          "displayQuantity": "x3",
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:db8d2165dc07"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-1775236557331:failure",
            "agent:andy:unit:12c311b2c6ae",
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:unit:5fe10ea9e30e",
            "agent:andy:chain-node:task-water-bucket-v1:failure"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 8,
          "sharedAcrossChains": 3
        },
        {
          "id": "agent:andy:unit:12c311b2c6ae",
          "type": "memory-unit",
          "label": "craft stone axe x1",
          "originalLabel": "craft stone axe x1",
          "name": "craft stone axe x1",
          "detail": "Craft 1 stone axe.",
          "rawCommand": "!craftRecipe(\"stone_axe\", 1)",
          "category": "craft",
          "activationCount": 1,
          "chainIds": [
            "task-1775236557331"
          ],
          "depths": [
            9
          ],
          "feedback": "Action output:\nPlaced crafting_table at (-30, 101, 17).\nSuccessfully crafted stone_axe, you now have 1 stone_axe.\nCollected 1 crafting_table.\n",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"stone_axe\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "stone_axe",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory stone_axe increased by 1 or contains at least 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            9
          ],
          "failureCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-1775236557331:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:12c311b2c6ae",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:42decf3ba8a1"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-1775236557331:failure",
            "agent:andy:unit:96c8898d4e44",
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 9,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:96c8898d4e44",
          "type": "memory-unit",
          "label": "move away 3",
          "originalLabel": "move away 3",
          "name": "move away 3",
          "detail": "!moveAway(3)",
          "rawCommand": "!moveAway(3)",
          "category": "movement",
          "activationCount": 1,
          "chainIds": [
            "task-1775236557331"
          ],
          "depths": [
            10
          ],
          "feedback": "Action output:\nFound non-destructive path.\nMoved away from (-29, 101, 17) to (-26, 103, 17).\n",
          "executable": true,
          "executableCommands": [
            "!moveAway(3)"
          ],
          "skills": [
            {
              "command": "moveAway",
              "args": [
                3
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "Command feedback must complete without failure markers.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            10
          ],
          "failureCondition": "Fire red dotted edge if command feedback fails.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-1775236557331:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "movement:96c8898d4e44",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:12c311b2c6ae"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-1775236557331:failure",
            "agent:andy:unit:805ae9d3b190"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 10,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:805ae9d3b190",
          "type": "memory-unit",
          "label": "give stone axe x1",
          "originalLabel": "give stone axe x1",
          "name": "give stone axe x1",
          "detail": "Deliver 1 stone axe to current requester.",
          "rawCommand": "!givePlayer(\"<current_sender>\", \"stone_axe\", 1)",
          "category": "handoff",
          "activationCount": 1,
          "chainIds": [
            "task-1775236557331"
          ],
          "depths": [
            11
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!givePlayer(\"<current_sender>\", \"stone_axe\", 1)"
          ],
          "skills": [
            {
              "command": "givePlayer",
              "args": [
                "<current_sender>",
                "stone_axe",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "Command feedback must complete without failure markers.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            11
          ],
          "failureCondition": "Fire red dotted edge if command feedback fails.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-1775236557331:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "handoff:805ae9d3b190",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:96c8898d4e44"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-1775236557331:failure"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 11,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:task-iron-sword-v1",
          "type": "instruction",
          "label": "craft an iron sword",
          "originalLabel": "craft an iron sword",
          "name": "craft an iron sword",
          "detail": "craft an iron sword",
          "instructionName": "craft an iron sword",
          "goalName": "craft an iron sword",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "task-iron-sword-v1"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:unit:48acaa32aa3b"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:unit:48acaa32aa3b",
          "redEdgeTarget": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "visualFamilyKey": "instruction:task-iron-sword-v1",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:unit:48acaa32aa3b"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "task-iron-sword-v1"
          ],
          "depths": [
            17
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [],
          "lastDecodedReason": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:task-iron-sword-v1",
            "agent:andy:unit:48acaa32aa3b",
            "agent:andy:unit:baad47443670",
            "agent:andy:unit:bd7c7474e149",
            "agent:andy:unit:4b6944cf0bf2",
            "agent:andy:unit:5f84250255ff",
            "agent:andy:unit:1a710462ac3d",
            "agent:andy:unit:db8d2165dc07",
            "agent:andy:unit:42decf3ba8a1",
            "agent:andy:unit:5fe10ea9e30e",
            "agent:andy:unit:e0621a26ae98",
            "agent:andy:unit:f257366aeba6",
            "agent:andy:unit:ab0398d2ac46",
            "agent:andy:unit:c6499d70c16f",
            "agent:andy:unit:d0c6a19252fc",
            "agent:andy:unit:d3c622e437ff",
            "agent:andy:unit:72abdb0f5534"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 17,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:baad47443670",
          "type": "memory-unit",
          "label": "collect oak log x5",
          "originalLabel": "collect oak log x5",
          "name": "collect oak log x5",
          "detail": "Collect 5 oak log.",
          "rawCommand": "!collectBlocks(\"oak_log\", 5)",
          "category": "collect",
          "activationCount": 1,
          "chainIds": [
            "task-iron-sword-v1"
          ],
          "depths": [
            2
          ],
          "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
          "executable": true,
          "executableCommands": [
            "!collectBlocks(\"oak_log\", 5)"
          ],
          "skills": [
            {
              "command": "collectBlocks",
              "args": [
                "oak_log",
                5
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory oak_log gained >= 5",
          "repeatCondition": "inventory progress increased but target is not reached",
          "repairCondition": "searchForBlock(\"oak_log\") again, reposition, then retry collect x1",
          "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "failureRepairStrategy": "searchForBlock(\"oak_log\") again, reposition, then retry collect x1",
          "macro": {
            "type": "collect",
            "item": "oak_log",
            "blockToBreak": "oak_log",
            "block_to_break": "oak_log",
            "verifyItem": "oak_log",
            "verify_item": "oak_log",
            "inventoryItemToVerify": "oak_log",
            "targetCount": 5,
            "target_count": 5,
            "successMode": "gain",
            "pureActionCommand": "!collectBlocks(\"oak_log\", 1)",
            "pure_command": "!collectBlocks(\"oak_log\", 1)",
            "numericalLabel": "5",
            "verifierLabel": "inventory oak_log increased",
            "successCondition": "inventory oak_log gained >= 5",
            "repeatCondition": "inventory progress increased but target is not reached",
            "repairCondition": "searchForBlock(\"oak_log\") again, reposition, then retry collect x1",
            "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
            "normalizedVisualLabel": "collect oak log",
            "visualFamilyKey": "collect:oak_log",
            "displayQuantity": "x5",
            "currentCounter": null
          },
          "itemName": "oak_log",
          "blockToBreak": "oak_log",
          "verifyItem": "oak_log",
          "targetCount": 5,
          "currentCounter": null,
          "pureActionCommand": "!collectBlocks(\"oak_log\", 1)",
          "sourceActionIndices": [
            2
          ],
          "failureCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "normalizedVisualLabel": "collect oak log",
          "visualFamilyKey": "collect:oak_log",
          "displayQuantity": "x5",
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:48acaa32aa3b"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:unit:bd7c7474e149"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "visualPosition": {
            "x": 669.9840771542434,
            "y": 694.0219247997908
          },
          "editorEdited": true,
          "expandsTo": [],
          "depth": 2,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:bd7c7474e149",
          "type": "memory-unit",
          "label": "craft oak planks x3",
          "originalLabel": "craft oak planks x3",
          "name": "craft oak planks x3",
          "detail": "Craft 3 oak planks.",
          "rawCommand": "!craftRecipe(\"oak_planks\", 3)",
          "category": "craft",
          "activationCount": 1,
          "chainIds": [
            "task-iron-sword-v1"
          ],
          "depths": [
            3
          ],
          "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"oak_planks\", 3)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "oak_planks",
                3
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory oak_planks increased by 3 or contains at least 3",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            3
          ],
          "failureCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:bd7c7474e149",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:baad47443670"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:unit:4b6944cf0bf2"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "visualPosition": {
            "x": 925.4500809074701,
            "y": 630.356331317121
          },
          "editorEdited": true,
          "expandsTo": [],
          "depth": 3,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:5fe10ea9e30e",
          "type": "memory-unit",
          "label": "craft stone pickaxe x1",
          "originalLabel": "craft stone pickaxe x1",
          "name": "craft stone pickaxe x1",
          "detail": "Craft 1 stone pickaxe.",
          "rawCommand": "!craftRecipe(\"stone_pickaxe\", 1)",
          "category": "craft",
          "activationCount": 2,
          "chainIds": [
            "task-iron-sword-v1",
            "task-water-bucket-v1"
          ],
          "depths": [
            9,
            9
          ],
          "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"stone_pickaxe\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "stone_pickaxe",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory stone_pickaxe increased by 1 or contains at least 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            9
          ],
          "failureCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:5fe10ea9e30e",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:42decf3ba8a1"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:unit:e0621a26ae98",
            "agent:andy:chain-node:task-water-bucket-v1:failure",
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 9,
          "sharedAcrossChains": 2
        },
        {
          "id": "agent:andy:unit:e0621a26ae98",
          "type": "memory-unit",
          "label": "collect stone x8",
          "originalLabel": "collect stone x8",
          "name": "collect stone x8",
          "detail": "Collect 8 stone.",
          "rawCommand": "!collectBlocks(\"stone\", 8)",
          "category": "collect",
          "activationCount": 2,
          "chainIds": [
            "task-iron-sword-v1",
            "task-water-bucket-v1"
          ],
          "depths": [
            10,
            10
          ],
          "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
          "executable": true,
          "executableCommands": [
            "!collectBlocks(\"stone\", 8)"
          ],
          "skills": [
            {
              "command": "collectBlocks",
              "args": [
                "stone",
                8
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory cobblestone gained >= 8",
          "repeatCondition": "inventory progress increased but target is not reached",
          "repairCondition": "searchForBlock(\"stone\") again, reposition, then retry collect x1",
          "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "failureRepairStrategy": "searchForBlock(\"stone\") again, reposition, then retry collect x1",
          "macro": {
            "type": "collect",
            "item": "stone",
            "blockToBreak": "stone",
            "block_to_break": "stone",
            "verifyItem": "cobblestone",
            "verify_item": "cobblestone",
            "inventoryItemToVerify": "cobblestone",
            "targetCount": 8,
            "target_count": 8,
            "successMode": "gain",
            "pureActionCommand": "!collectBlocks(\"stone\", 1)",
            "pure_command": "!collectBlocks(\"stone\", 1)",
            "numericalLabel": "8",
            "verifierLabel": "inventory cobblestone increased",
            "successCondition": "inventory cobblestone gained >= 8",
            "repeatCondition": "inventory progress increased but target is not reached",
            "repairCondition": "searchForBlock(\"stone\") again, reposition, then retry collect x1",
            "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
            "normalizedVisualLabel": "collect stone",
            "visualFamilyKey": "collect:stone",
            "displayQuantity": "x8",
            "currentCounter": null
          },
          "itemName": "cobblestone",
          "blockToBreak": "stone",
          "verifyItem": "cobblestone",
          "targetCount": 8,
          "currentCounter": null,
          "pureActionCommand": "!collectBlocks(\"stone\", 1)",
          "sourceActionIndices": [
            10
          ],
          "failureCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "normalizedVisualLabel": "collect stone",
          "visualFamilyKey": "collect:stone",
          "displayQuantity": "x8",
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:5fe10ea9e30e"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:unit:f257366aeba6",
            "agent:andy:chain-node:task-water-bucket-v1:failure"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 10,
          "sharedAcrossChains": 2
        },
        {
          "id": "agent:andy:unit:f257366aeba6",
          "type": "memory-unit",
          "label": "craft furnace x1",
          "originalLabel": "craft furnace x1",
          "name": "craft furnace x1",
          "detail": "Craft 1 furnace.",
          "rawCommand": "!craftRecipe(\"furnace\", 1)",
          "category": "craft",
          "activationCount": 2,
          "chainIds": [
            "task-iron-sword-v1",
            "task-water-bucket-v1"
          ],
          "depths": [
            11,
            11
          ],
          "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"furnace\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "furnace",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory furnace increased by 1 or contains at least 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            11
          ],
          "failureCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:f257366aeba6",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:e0621a26ae98"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:unit:ab0398d2ac46",
            "agent:andy:chain-node:task-water-bucket-v1:failure",
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 11,
          "sharedAcrossChains": 2
        },
        {
          "id": "agent:andy:unit:ab0398d2ac46",
          "type": "memory-unit",
          "label": "search iron ore",
          "originalLabel": "search iron ore",
          "name": "search iron ore",
          "detail": "Search for iron ore within 511 blocks.",
          "rawCommand": "!searchForBlock(\"iron_ore\", 511)",
          "category": "search",
          "activationCount": 2,
          "chainIds": [
            "task-iron-sword-v1",
            "task-water-bucket-v1"
          ],
          "depths": [
            12,
            12
          ],
          "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
          "executable": true,
          "executableCommands": [
            "!searchForBlock(\"iron_ore\", 511)"
          ],
          "skills": [
            {
              "command": "searchForBlock",
              "args": [
                "iron_ore",
                511
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "Command feedback must complete without failure markers.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            12
          ],
          "failureCondition": "Fire red dotted edge if command feedback fails.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "search:ab0398d2ac46",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:f257366aeba6"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:unit:c6499d70c16f",
            "agent:andy:chain-node:task-water-bucket-v1:failure",
            "agent:andy:unit:5e71ac8b9d2c"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 12,
          "sharedAcrossChains": 2
        },
        {
          "id": "agent:andy:unit:c6499d70c16f",
          "type": "memory-unit",
          "label": "collect iron ore x2",
          "originalLabel": "collect iron ore x2",
          "name": "collect iron ore x2",
          "detail": "Collect 2 iron ore.",
          "rawCommand": "!collectBlocks(\"iron_ore\", 2)",
          "category": "collect",
          "activationCount": 1,
          "chainIds": [
            "task-iron-sword-v1"
          ],
          "depths": [
            13
          ],
          "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
          "executable": true,
          "executableCommands": [
            "!collectBlocks(\"iron_ore\", 2)"
          ],
          "skills": [
            {
              "command": "collectBlocks",
              "args": [
                "iron_ore",
                2
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory raw_iron gained >= 2",
          "repeatCondition": "inventory progress increased but target is not reached",
          "repairCondition": "searchForBlock(\"iron_ore\") again, reposition, then retry collect x1",
          "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "failureRepairStrategy": "searchForBlock(\"iron_ore\") again, reposition, then retry collect x1",
          "macro": {
            "type": "collect",
            "item": "iron_ore",
            "blockToBreak": "iron_ore",
            "block_to_break": "iron_ore",
            "verifyItem": "raw_iron",
            "verify_item": "raw_iron",
            "inventoryItemToVerify": "raw_iron",
            "targetCount": 2,
            "target_count": 2,
            "successMode": "gain",
            "pureActionCommand": "!collectBlocks(\"iron_ore\", 1)",
            "pure_command": "!collectBlocks(\"iron_ore\", 1)",
            "numericalLabel": "2",
            "verifierLabel": "inventory raw_iron increased",
            "successCondition": "inventory raw_iron gained >= 2",
            "repeatCondition": "inventory progress increased but target is not reached",
            "repairCondition": "searchForBlock(\"iron_ore\") again, reposition, then retry collect x1",
            "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
            "normalizedVisualLabel": "collect iron ore",
            "visualFamilyKey": "collect:iron_ore",
            "displayQuantity": "x2",
            "currentCounter": null
          },
          "itemName": "raw_iron",
          "blockToBreak": "iron_ore",
          "verifyItem": "raw_iron",
          "targetCount": 2,
          "currentCounter": null,
          "pureActionCommand": "!collectBlocks(\"iron_ore\", 1)",
          "sourceActionIndices": [
            13
          ],
          "failureCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "normalizedVisualLabel": "collect iron ore",
          "visualFamilyKey": "collect:iron_ore",
          "displayQuantity": "x2",
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:ab0398d2ac46"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:unit:d0c6a19252fc"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 13,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:d0c6a19252fc",
          "type": "memory-unit",
          "label": "place here furnace",
          "originalLabel": "place here furnace",
          "name": "place here furnace",
          "detail": "!placeHere(\"furnace\")",
          "rawCommand": "!placeHere(\"furnace\")",
          "category": "interact",
          "activationCount": 2,
          "chainIds": [
            "task-iron-sword-v1",
            "task-water-bucket-v1"
          ],
          "depths": [
            14,
            14
          ],
          "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
          "executable": true,
          "executableCommands": [
            "!placeHere(\"furnace\")"
          ],
          "skills": [
            {
              "command": "placeHere",
              "args": [
                "furnace"
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [
            "furnace"
          ],
          "successCondition": "Command feedback must complete without failure markers.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            14
          ],
          "failureCondition": "Fire red dotted edge if command feedback fails.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "interact:d0c6a19252fc",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:c6499d70c16f",
            "agent:andy:unit:5e71ac8b9d2c"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:unit:d3c622e437ff",
            "agent:andy:chain-node:task-water-bucket-v1:failure",
            "agent:andy:unit:f23357081ce8"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 14,
          "sharedAcrossChains": 2
        },
        {
          "id": "agent:andy:unit:d3c622e437ff",
          "type": "memory-unit",
          "label": "smelt item raw iron 2",
          "originalLabel": "smelt item raw iron 2",
          "name": "smelt item raw iron 2",
          "detail": "!smeltItem(\"raw_iron\", 2)",
          "rawCommand": "!smeltItem(\"raw_iron\", 2)",
          "category": "system",
          "activationCount": 1,
          "chainIds": [
            "task-iron-sword-v1"
          ],
          "depths": [
            15
          ],
          "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
          "executable": true,
          "executableCommands": [
            "!smeltItem(\"raw_iron\", 2)"
          ],
          "skills": [
            {
              "command": "smeltItem",
              "args": [
                "raw_iron",
                2
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [
            "raw_iron"
          ],
          "successCondition": "Command feedback must complete without failure markers.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            15
          ],
          "failureCondition": "Fire red dotted edge if command feedback fails.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "system:d3c622e437ff",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:d0c6a19252fc"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:unit:72abdb0f5534"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 15,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:72abdb0f5534",
          "type": "memory-unit",
          "label": "craft iron sword x1",
          "originalLabel": "craft iron sword x1",
          "name": "craft iron sword x1",
          "detail": "Craft 1 iron sword.",
          "rawCommand": "!craftRecipe(\"iron_sword\", 1)",
          "category": "craft",
          "activationCount": 1,
          "chainIds": [
            "task-iron-sword-v1"
          ],
          "depths": [
            16
          ],
          "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"iron_sword\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "iron_sword",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory iron_sword increased by 1 or contains at least 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            16
          ],
          "failureCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:72abdb0f5534",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:d3c622e437ff"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 16,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:task-water-bucket-v1",
          "type": "instruction",
          "label": "craft a water bucket",
          "originalLabel": "craft a water bucket",
          "name": "craft a water bucket",
          "detail": "craft a water bucket",
          "instructionName": "craft a water bucket",
          "goalName": "craft a water bucket",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "task-water-bucket-v1"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:unit:48acaa32aa3b"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:unit:48acaa32aa3b",
          "redEdgeTarget": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "visualFamilyKey": "instruction:task-water-bucket-v1",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:craft_water_bucket:task_water_bucket_v1",
            "agent:andy:chain-node:seed-wooden-sword-v1:failure",
            "agent:andy:chain-node:task-1775236557331:failure",
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:chain-node:task-flint-and-steel-v1:failure",
            "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
            "agent:andy:chain-node:task-stone-shovel-v1:failure",
            "agent:andy:chain-node:task-crafting-table-v1:failure",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
            "agent:andy:chain-node:latest-session-4780f929b0fe:failure",
            "agent:andy:chain-node:latest-session-f529d174aee2:failure",
            "agent:andy:chain-node:latest-session-71e1d30d9a3e:failure",
            "agent:andy:chain-node:latest-session-b8e712707bfa:failure",
            "agent:andy:chain-node:latest-session-454de0aaf9d8:failure",
            "agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure",
            "agent:andy:chain-node:latest-session-40823d7852fe:failure",
            "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
            "agent:andy:chain-node:latest-session-13743c67fe56:failure",
            "agent:andy:chain-node:latest-session-f3ccdbb37c10:failure"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-water-bucket-v1:failure",
            "agent:andy:unit:48acaa32aa3b"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "visualPosition": {
            "x": 183.84534658539056,
            "y": 966.0278989753066
          },
          "editorEdited": true,
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "task-water-bucket-v1"
          ],
          "depths": [
            19
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [
            {
              "timestamp": "2026-06-01T20:32:47.500Z",
              "chain_id": "task-water-bucket-v1",
              "chain_name": "craft a water bucket",
              "failed_node": "collect oak log x4",
              "failed_command": "!collectBlocks(\"oak_log\", 1)",
              "raw_reason": "maxNoProgressAttempts exceeded",
              "reason_type": "unknown_failure",
              "source_node_id": "chain:task-water-bucket-v1:step:002:f275c077278c",
              "inventory_snapshot": {
                "oak_log": 3,
                "wheat_seeds": 1,
                "oak_planks": 2
              },
              "bot_position": {
                "x": 115,
                "y": 68,
                "z": 287
              },
              "recent_outputs": [
                "maxNoProgressAttempts exceeded"
              ]
            },
            {
              "timestamp": "2026-06-01T20:32:45.344Z",
              "chain_id": "task-water-bucket-v1",
              "chain_name": "craft a water bucket",
              "failed_node": "collect oak log x4",
              "failed_command": "!collectBlocks(\"oak_log\", 1)",
              "raw_reason": "maxNoProgressAttempts exceeded",
              "reason_type": "unknown_failure",
              "source_node_id": "chain:task-water-bucket-v1:step:002:f275c077278c",
              "inventory_snapshot": {
                "oak_log": 3,
                "wheat_seeds": 1,
                "oak_planks": 2
              },
              "bot_position": {
                "x": 115,
                "y": 68,
                "z": 286
              },
              "recent_outputs": [
                "maxNoProgressAttempts exceeded"
              ]
            },
            {
              "timestamp": "2026-06-01T17:54:02.745Z",
              "chain_id": "task-water-bucket-v1",
              "chain_name": "craft a water bucket",
              "failed_node": "use on bucket water",
              "failed_command": "!useOn(\"bucket\", \"water\")",
              "raw_reason": "Action output: | Equipped bucket. | Cursor ray sees stone at [137,38,257]; still using bucket because fluids are not normal raycast blocks. | Bucket click did not collect water; trying to clear more visible space around the source. | Cleared more visible space around water by breaking stone at [140,38,257] from dry perch. | Equipped bucket. | Cursor ray sees stone at [137,38,257]; still using bucket because fluids are not normal raycast blocks. | Failed to collect water with bucket from [140,37,257]. |",
              "reason_type": "unknown_failure",
              "source_node_id": "chain:task-water-bucket-v1:step:018:8cf0285f169b",
              "inventory_snapshot": {
                "cobblestone": 129,
                "bucket": 1,
                "white_bed": 1,
                "wooden_pickaxe": 1,
                "oak_planks": 3,
                "dirt": 15,
                "crafting_table": 1,
                "raw_iron": 1
              },
              "bot_position": {
                "x": 136,
                "y": 37,
                "z": 257
              },
              "recent_outputs": [
                "Action output: | Equipped bucket. | Cursor ray sees stone at [137,38,257]; still using bucket because fluids are not normal raycast blocks. | Bucket click did not collect water; trying to clear more visible space around the source. | Cleared more visible space around water by breaking stone at [140,38,257] from dry perch. | Equipped bucket. | Cursor ray sees stone at [137,38,257]; still using bucket because fluids are not normal raycast blocks. | Failed to collect water with bucket from [140,37,257]. |"
              ]
            },
            {
              "timestamp": "2026-05-31T23:31:04.727Z",
              "chain_id": "task-water-bucket-v1",
              "chain_name": "craft a water bucket",
              "failed_node": "use on bucket water",
              "failed_command": "!useOn(\"bucket\", \"water\")",
              "raw_reason": "Action output: | No dry standing spot found near source water at [146,42,192]. | Could not find a dry reachable spot to collect water. |",
              "reason_type": "unknown_failure",
              "source_node_id": "chain:task-water-bucket-v1:step:018:8cf0285f169b",
              "inventory_snapshot": {
                "oak_planks": 1,
                "bucket": 1,
                "stone_pickaxe": 1,
                "cobblestone": 11,
                "wooden_pickaxe": 1,
                "dirt": 8,
                "crafting_table": 2
              },
              "bot_position": {
                "x": 146,
                "y": 44,
                "z": 193
              },
              "recent_outputs": [
                "Action output: | No dry standing spot found near source water at [146,42,192]. | Could not find a dry reachable spot to collect water. |"
              ]
            },
            {
              "timestamp": "2026-05-31T23:31:04.669Z",
              "chain_id": "task-water-bucket-v1",
              "chain_name": "craft a water bucket",
              "failed_node": "use on bucket water",
              "failed_command": "!useOn(\"bucket\", \"water\")",
              "raw_reason": "Action output: | No dry standing spot found near source water at [146,42,192]. | Could not find a dry reachable spot to collect water. |",
              "reason_type": "unknown_failure",
              "source_node_id": "chain:task-water-bucket-v1:step:018:8cf0285f169b",
              "inventory_snapshot": {
                "oak_planks": 1,
                "bucket": 1,
                "stone_pickaxe": 1,
                "cobblestone": 11,
                "wooden_pickaxe": 1,
                "dirt": 8,
                "crafting_table": 2
              },
              "bot_position": {
                "x": 146,
                "y": 44,
                "z": 193
              },
              "recent_outputs": [
                "Action output: | No dry standing spot found near source water at [146,42,192]. | Could not find a dry reachable spot to collect water. |"
              ]
            }
          ],
          "lastDecodedReason": "unknown_failure",
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:unit:48acaa32aa3b",
            "agent:andy:unit:f275c077278c",
            "agent:andy:unit:4dcbba1314e9",
            "agent:andy:unit:4b6944cf0bf2",
            "agent:andy:unit:e51e58097e37",
            "agent:andy:unit:1a710462ac3d",
            "agent:andy:unit:db8d2165dc07",
            "agent:andy:unit:42decf3ba8a1",
            "agent:andy:unit:5fe10ea9e30e",
            "agent:andy:unit:e0621a26ae98",
            "agent:andy:unit:f257366aeba6",
            "agent:andy:unit:ab0398d2ac46",
            "agent:andy:unit:5e71ac8b9d2c",
            "agent:andy:unit:d0c6a19252fc",
            "agent:andy:unit:f23357081ce8",
            "agent:andy:unit:b67634719906",
            "agent:andy:unit:fdfba5c5685d",
            "agent:andy:unit:8cf0285f169b"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 19,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:5e71ac8b9d2c",
          "type": "memory-unit",
          "label": "collect iron ore x3",
          "originalLabel": "collect iron ore x3",
          "name": "collect iron ore x3",
          "detail": "Collect 3 iron ore.",
          "rawCommand": "!collectBlocks(\"iron_ore\", 3)",
          "category": "collect",
          "activationCount": 1,
          "chainIds": [
            "task-water-bucket-v1"
          ],
          "depths": [
            13
          ],
          "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
          "executable": true,
          "executableCommands": [
            "!collectBlocks(\"iron_ore\", 3)"
          ],
          "skills": [
            {
              "command": "collectBlocks",
              "args": [
                "iron_ore",
                3
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory raw_iron gained >= 3",
          "repeatCondition": "inventory progress increased but target is not reached",
          "repairCondition": "searchForBlock(\"iron_ore\") again, reposition, then retry collect x1",
          "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "failureRepairStrategy": "searchForBlock(\"iron_ore\") again, reposition, then retry collect x1",
          "macro": {
            "type": "collect",
            "item": "iron_ore",
            "blockToBreak": "iron_ore",
            "block_to_break": "iron_ore",
            "verifyItem": "raw_iron",
            "verify_item": "raw_iron",
            "inventoryItemToVerify": "raw_iron",
            "targetCount": 3,
            "target_count": 3,
            "successMode": "gain",
            "pureActionCommand": "!collectBlocks(\"iron_ore\", 1)",
            "pure_command": "!collectBlocks(\"iron_ore\", 1)",
            "numericalLabel": "3",
            "verifierLabel": "inventory raw_iron increased",
            "successCondition": "inventory raw_iron gained >= 3",
            "repeatCondition": "inventory progress increased but target is not reached",
            "repairCondition": "searchForBlock(\"iron_ore\") again, reposition, then retry collect x1",
            "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
            "normalizedVisualLabel": "collect iron ore",
            "visualFamilyKey": "collect:iron_ore",
            "displayQuantity": "x3",
            "currentCounter": null
          },
          "itemName": "raw_iron",
          "blockToBreak": "iron_ore",
          "verifyItem": "raw_iron",
          "targetCount": 3,
          "currentCounter": null,
          "pureActionCommand": "!collectBlocks(\"iron_ore\", 1)",
          "sourceActionIndices": [
            13
          ],
          "failureCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "normalizedVisualLabel": "collect iron ore",
          "visualFamilyKey": "collect:iron_ore",
          "displayQuantity": "x3",
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:ab0398d2ac46"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-water-bucket-v1:failure",
            "agent:andy:unit:d0c6a19252fc"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 13,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:f23357081ce8",
          "type": "memory-unit",
          "label": "smelt item raw iron 3",
          "originalLabel": "smelt item raw iron 3",
          "name": "smelt item raw iron 3",
          "detail": "!smeltItem(\"raw_iron\", 3)",
          "rawCommand": "!smeltItem(\"raw_iron\", 3)",
          "category": "system",
          "activationCount": 1,
          "chainIds": [
            "task-water-bucket-v1"
          ],
          "depths": [
            15
          ],
          "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
          "executable": true,
          "executableCommands": [
            "!smeltItem(\"raw_iron\", 3)"
          ],
          "skills": [
            {
              "command": "smeltItem",
              "args": [
                "raw_iron",
                3
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [
            "raw_iron"
          ],
          "successCondition": "Command feedback must complete without failure markers.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            15
          ],
          "failureCondition": "Fire red dotted edge if command feedback fails.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "system:f23357081ce8",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:d0c6a19252fc"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-water-bucket-v1:failure",
            "agent:andy:unit:b67634719906"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 15,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:b67634719906",
          "type": "memory-unit",
          "label": "craft bucket x1",
          "originalLabel": "craft bucket x1",
          "name": "craft bucket x1",
          "detail": "Craft 1 bucket.",
          "rawCommand": "!craftRecipe(\"bucket\", 1)",
          "category": "craft",
          "activationCount": 1,
          "chainIds": [
            "task-water-bucket-v1"
          ],
          "depths": [
            16
          ],
          "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"bucket\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "bucket",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory bucket increased by 1 or contains at least 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            16
          ],
          "failureCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:b67634719906",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:f23357081ce8"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-water-bucket-v1:failure",
            "agent:andy:unit:fdfba5c5685d",
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 16,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:fdfba5c5685d",
          "type": "memory-unit",
          "label": "search water",
          "originalLabel": "search water",
          "name": "search water",
          "detail": "Search for water within 511 blocks.",
          "rawCommand": "!searchForBlock(\"water\", 511)",
          "category": "search",
          "activationCount": 1,
          "chainIds": [
            "task-water-bucket-v1"
          ],
          "depths": [
            17
          ],
          "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
          "executable": true,
          "executableCommands": [
            "!searchForBlock(\"water\", 511)"
          ],
          "skills": [
            {
              "command": "searchForBlock",
              "args": [
                "water",
                511
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "Command feedback must complete without failure markers.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            17
          ],
          "failureCondition": "Fire red dotted edge if command feedback fails.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "search:fdfba5c5685d",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:b67634719906"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-water-bucket-v1:failure",
            "agent:andy:unit:8cf0285f169b"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 17,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:8cf0285f169b",
          "type": "memory-unit",
          "label": "use on bucket water",
          "originalLabel": "use on bucket water",
          "name": "use on bucket water",
          "detail": "!useOn(\"bucket\", \"water\")",
          "rawCommand": "!useOn(\"bucket\", \"water\")",
          "category": "interact",
          "activationCount": 1,
          "chainIds": [
            "task-water-bucket-v1"
          ],
          "depths": [
            18
          ],
          "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
          "executable": true,
          "executableCommands": [
            "!useOn(\"bucket\", \"water\")"
          ],
          "skills": [
            {
              "command": "useOn",
              "args": [
                "bucket",
                "water"
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [
            "bucket"
          ],
          "successCondition": "Command feedback must complete without failure markers.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            18
          ],
          "failureCondition": "Fire red dotted edge if command feedback fails.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "interact:8cf0285f169b",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:fdfba5c5685d"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-water-bucket-v1:failure"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 18,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "instruction",
          "label": "acquire flint and steel",
          "originalLabel": "acquire flint and steel",
          "name": "acquire flint and steel",
          "detail": "acquire flint and steel",
          "instructionName": "acquire flint and steel",
          "goalName": "acquire flint and steel",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:chain-node:task-flint-and-steel-v1:search_acacia_log"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:search_acacia_log",
          "redEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "visualFamilyKey": "instruction:task-flint-and-steel-v1",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:acquire_flint_and_steel:task_flint_and_steel_v1",
            "agent:andy:chain-node:seed-wooden-sword-v1:failure",
            "agent:andy:chain-node:task-1775236557331:failure",
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:chain-node:task-water-bucket-v1:failure",
            "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
            "agent:andy:chain-node:task-stone-shovel-v1:failure",
            "agent:andy:chain-node:task-crafting-table-v1:failure",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
            "agent:andy:chain-node:latest-session-4780f929b0fe:failure",
            "agent:andy:chain-node:latest-session-f529d174aee2:failure",
            "agent:andy:chain-node:latest-session-71e1d30d9a3e:failure",
            "agent:andy:chain-node:latest-session-b8e712707bfa:failure",
            "agent:andy:chain-node:latest-session-454de0aaf9d8:failure",
            "agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure",
            "agent:andy:chain-node:latest-session-40823d7852fe:failure",
            "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
            "agent:andy:chain-node:latest-session-13743c67fe56:failure",
            "agent:andy:chain-node:latest-session-f3ccdbb37c10:failure"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:failure",
            "agent:andy:chain-node:task-flint-and-steel-v1:search_acacia_log"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "visualPosition": {
            "x": 194.51095737179074,
            "y": 834.8516030798762
          },
          "editorEdited": true,
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            19
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [],
          "lastDecodedReason": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:chain-node:task-flint-and-steel-v1:search_acacia_log",
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_acacia_log",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_acacia_planks",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_crafting_table",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_stick",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_wooden_pickaxe",
            "agent:andy:chain-node:task-flint-and-steel-v1:search_stone",
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_stone_for_tools",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_stone_pickaxe",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_furnace",
            "agent:andy:chain-node:task-flint-and-steel-v1:search_iron_ore",
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_iron_ore",
            "agent:andy:chain-node:task-flint-and-steel-v1:smelt_raw_iron",
            "agent:andy:chain-node:task-flint-and-steel-v1:instruction-ref:craft_stone_shovel:task_stone_shovel_v1",
            "agent:andy:chain-node:task-flint-and-steel-v1:search_gravel",
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_gravel_once",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_flint_and_steel"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 19,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:search_acacia_log",
          "type": "search",
          "category": "search",
          "label": "search acacia log",
          "originalLabel": "search acacia log",
          "name": "search acacia log",
          "detail": "A usable acacia_log source block is found.",
          "rawCommand": "!searchForBlock(\"acacia_log\", 511)",
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            1
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!searchForBlock(\"acacia_log\", 511)"
          ],
          "skills": [
            {
              "command": "searchForBlock",
              "args": [
                "acacia_log",
                511
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "A usable acacia_log source block is found.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "No reachable acacia_log source is found.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:collect_acacia_log",
          "redEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            1
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "search:search_acacia_log",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:instruction:task-flint-and-steel-v1"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_acacia_log",
            "agent:andy:chain-node:task-flint-and-steel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 1,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:collect_acacia_log",
          "type": "collect",
          "category": "collect",
          "label": "collect acacia log x5",
          "originalLabel": "collect acacia log x5",
          "name": "collect acacia log x5",
          "detail": "inventory acacia_log gained >= 5",
          "rawCommand": "!collectBlocks(\"acacia_log\", 5)",
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            2
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!collectBlocks(\"acacia_log\", 5)"
          ],
          "skills": [
            {
              "command": "collectBlocks",
              "args": [
                "acacia_log",
                5
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory acacia_log gained >= 5",
          "repeatCondition": "inventory progress increased but target is not reached",
          "repairCondition": "searchForBlock(\"acacia_log\") again, reposition, then retry collect x1",
          "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "failureCondition": "collect macro cannot verify required inventory gain after attempts/repairs.",
          "failureRepairStrategy": "searchForBlock(\"acacia_log\") again, reposition, then retry collect x1",
          "blueEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:craft_acacia_planks",
          "redEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": 5,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            2
          ],
          "macro": {
            "type": "collect",
            "item": "acacia_log",
            "blockToBreak": "acacia_log",
            "block_to_break": "acacia_log",
            "verifyItem": "acacia_log",
            "verify_item": "acacia_log",
            "inventoryItemToVerify": "acacia_log",
            "targetCount": 5,
            "target_count": 5,
            "successMode": "gain",
            "pureActionCommand": "!collectBlocks(\"acacia_log\", 1)",
            "pure_command": "!collectBlocks(\"acacia_log\", 1)",
            "numericalLabel": "5",
            "verifierLabel": "inventory acacia_log increased",
            "successCondition": "inventory acacia_log gained >= 5",
            "repeatCondition": "inventory progress increased but target is not reached",
            "repairCondition": "searchForBlock(\"acacia_log\") again, reposition, then retry collect x1",
            "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
            "normalizedVisualLabel": "collect acacia log",
            "visualFamilyKey": "collect:acacia_log",
            "displayQuantity": "x5",
            "currentCounter": null
          },
          "normalizedVisualLabel": "collect acacia log",
          "visualFamilyKey": "collect:acacia_log",
          "displayQuantity": "x5",
          "itemName": "acacia_log",
          "blockToBreak": "acacia_log",
          "verifyItem": "acacia_log",
          "targetCount": 5,
          "currentCounter": null,
          "pureActionCommand": "!collectBlocks(\"acacia_log\", 1)",
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:search_acacia_log"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_acacia_planks",
            "agent:andy:chain-node:task-flint-and-steel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 2,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_acacia_planks",
          "type": "craft",
          "category": "craft",
          "label": "craft acacia planks x3",
          "originalLabel": "craft acacia planks x3",
          "name": "craft acacia planks x3",
          "detail": "inventory acacia_planks increased by 3 or contains at least 3",
          "rawCommand": "!craftRecipe(\"acacia_planks\", 3)",
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            3
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"acacia_planks\", 3)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "acacia_planks",
                3
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory acacia_planks increased by 3 or contains at least 3",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureCondition": "inventory acacia_planks target is not verified after crafting or repair attempts fail.",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "blueEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:craft_crafting_table",
          "redEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "storedOutputs": [
            "acacia_planks"
          ],
          "outputItem": "acacia_planks",
          "requiredQuantity": 3,
          "targetItem": "acacia_planks",
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            3
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:craft_acacia_planks_x3",
          "displayQuantity": null,
          "itemName": "acacia_planks",
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_acacia_log"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_crafting_table",
            "agent:andy:chain-node:task-flint-and-steel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 3,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_crafting_table",
          "type": "craft",
          "category": "craft",
          "label": "craft crafting table x1",
          "originalLabel": "craft crafting table x1",
          "name": "craft crafting table x1",
          "detail": "inventory crafting_table increased by 1 or contains at least 1",
          "rawCommand": "!craftRecipe(\"crafting_table\", 1)",
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            4
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"crafting_table\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "crafting_table",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory crafting_table increased by 1 or contains at least 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureCondition": "inventory crafting_table target is not verified after crafting or repair attempts fail.",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "blueEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:craft_stick",
          "redEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "storedOutputs": [
            "crafting_table"
          ],
          "outputItem": "crafting_table",
          "requiredQuantity": 1,
          "targetItem": "crafting_table",
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            4
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:craft_crafting_table_x1",
          "displayQuantity": null,
          "itemName": "crafting_table",
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_acacia_planks"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_stick",
            "agent:andy:chain-node:task-flint-and-steel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 4,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_stick",
          "type": "craft",
          "category": "craft",
          "label": "craft stick x1",
          "originalLabel": "craft stick x1",
          "name": "craft stick x1",
          "detail": "inventory stick increased by 1 or contains at least 1",
          "rawCommand": "!craftRecipe(\"stick\", 1)",
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            5
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"stick\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "stick",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory stick increased by 1 or contains at least 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureCondition": "inventory stick target is not verified after crafting or repair attempts fail.",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "blueEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:craft_wooden_pickaxe",
          "redEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "storedOutputs": [
            "stick"
          ],
          "outputItem": "stick",
          "requiredQuantity": 1,
          "targetItem": "stick",
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            5
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:craft_stick_x1",
          "displayQuantity": null,
          "itemName": "stick",
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_crafting_table"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_wooden_pickaxe",
            "agent:andy:chain-node:task-flint-and-steel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 5,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_wooden_pickaxe",
          "type": "craft",
          "category": "craft",
          "label": "craft wooden pickaxe x1",
          "originalLabel": "craft wooden pickaxe x1",
          "name": "craft wooden pickaxe x1",
          "detail": "inventory wooden_pickaxe increased by 1 or contains at least 1",
          "rawCommand": "!craftRecipe(\"wooden_pickaxe\", 1)",
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            6
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"wooden_pickaxe\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "wooden_pickaxe",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory wooden_pickaxe increased by 1 or contains at least 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureCondition": "inventory wooden_pickaxe target is not verified after crafting or repair attempts fail.",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "blueEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:search_stone",
          "redEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "storedOutputs": [
            "wooden_pickaxe"
          ],
          "outputItem": "wooden_pickaxe",
          "requiredQuantity": 1,
          "targetItem": "wooden_pickaxe",
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            6
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:craft_wooden_pickaxe_x1",
          "displayQuantity": null,
          "itemName": "wooden_pickaxe",
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_stick"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:search_stone",
            "agent:andy:chain-node:task-flint-and-steel-v1:failure",
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 6,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:search_stone",
          "type": "search",
          "category": "search",
          "label": "search stone",
          "originalLabel": "search stone",
          "name": "search stone",
          "detail": "A usable stone source block is found.",
          "rawCommand": "!searchForBlock(\"stone\", 511)",
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            7
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!searchForBlock(\"stone\", 511)"
          ],
          "skills": [
            {
              "command": "searchForBlock",
              "args": [
                "stone",
                511
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "A usable stone source block is found.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "No reachable stone source is found.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:collect_stone_for_tools",
          "redEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            7
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "search:search_stone",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_wooden_pickaxe"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_stone_for_tools",
            "agent:andy:chain-node:task-flint-and-steel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 7,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:collect_stone_for_tools",
          "type": "collect",
          "category": "collect",
          "label": "collect stone x11",
          "originalLabel": "collect stone x11",
          "name": "collect stone x11",
          "detail": "inventory cobblestone gained >= 11",
          "rawCommand": "!collectBlocks(\"stone\", 11)",
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            8
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!collectBlocks(\"stone\", 11)"
          ],
          "skills": [
            {
              "command": "collectBlocks",
              "args": [
                "stone",
                11
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory cobblestone gained >= 11",
          "repeatCondition": "inventory progress increased but target is not reached",
          "repairCondition": "searchForBlock(\"stone\") again, reposition, then retry collect x1",
          "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "failureCondition": "collect macro cannot verify required inventory gain after attempts/repairs.",
          "failureRepairStrategy": "searchForBlock(\"stone\") again, reposition, then retry collect x1",
          "blueEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:craft_stone_pickaxe",
          "redEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": 11,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            8
          ],
          "macro": {
            "type": "collect",
            "item": "stone",
            "blockToBreak": "stone",
            "block_to_break": "stone",
            "verifyItem": "cobblestone",
            "verify_item": "cobblestone",
            "inventoryItemToVerify": "cobblestone",
            "targetCount": 11,
            "target_count": 11,
            "successMode": "gain",
            "pureActionCommand": "!collectBlocks(\"stone\", 1)",
            "pure_command": "!collectBlocks(\"stone\", 1)",
            "numericalLabel": "11",
            "verifierLabel": "inventory cobblestone increased",
            "successCondition": "inventory cobblestone gained >= 11",
            "repeatCondition": "inventory progress increased but target is not reached",
            "repairCondition": "searchForBlock(\"stone\") again, reposition, then retry collect x1",
            "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
            "normalizedVisualLabel": "collect stone",
            "visualFamilyKey": "collect:stone",
            "displayQuantity": "x11",
            "currentCounter": null
          },
          "normalizedVisualLabel": "collect stone",
          "visualFamilyKey": "collect:stone",
          "displayQuantity": "x11",
          "itemName": "cobblestone",
          "blockToBreak": "stone",
          "verifyItem": "cobblestone",
          "targetCount": 11,
          "currentCounter": null,
          "pureActionCommand": "!collectBlocks(\"stone\", 1)",
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:search_stone"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_stone_pickaxe",
            "agent:andy:chain-node:task-flint-and-steel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 8,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_stone_pickaxe",
          "type": "craft",
          "category": "craft",
          "label": "craft stone pickaxe x1",
          "originalLabel": "craft stone pickaxe x1",
          "name": "craft stone pickaxe x1",
          "detail": "inventory stone_pickaxe increased by 1 or contains at least 1",
          "rawCommand": "!craftRecipe(\"stone_pickaxe\", 1)",
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            9
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"stone_pickaxe\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "stone_pickaxe",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory stone_pickaxe increased by 1 or contains at least 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureCondition": "inventory stone_pickaxe target is not verified after crafting or repair attempts fail.",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "blueEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:craft_furnace",
          "redEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "storedOutputs": [
            "stone_pickaxe"
          ],
          "outputItem": "stone_pickaxe",
          "requiredQuantity": 1,
          "targetItem": "stone_pickaxe",
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            9
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:craft_stone_pickaxe_x1",
          "displayQuantity": null,
          "itemName": "stone_pickaxe",
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_stone_for_tools"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_furnace",
            "agent:andy:chain-node:task-flint-and-steel-v1:failure",
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 9,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_furnace",
          "type": "craft",
          "category": "craft",
          "label": "craft furnace x1",
          "originalLabel": "craft furnace x1",
          "name": "craft furnace x1",
          "detail": "inventory furnace increased by 1 or contains at least 1",
          "rawCommand": "!craftRecipe(\"furnace\", 1)",
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            10
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"furnace\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "furnace",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory furnace increased by 1 or contains at least 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureCondition": "inventory furnace target is not verified after crafting or repair attempts fail.",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "blueEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:search_iron_ore",
          "redEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "storedOutputs": [
            "furnace"
          ],
          "outputItem": "furnace",
          "requiredQuantity": 1,
          "targetItem": "furnace",
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            10
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:craft_furnace_x1",
          "displayQuantity": null,
          "itemName": "furnace",
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_stone_pickaxe"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:search_iron_ore",
            "agent:andy:chain-node:task-flint-and-steel-v1:failure",
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 10,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:search_iron_ore",
          "type": "search",
          "category": "search",
          "label": "search iron ore",
          "originalLabel": "search iron ore",
          "name": "search iron ore",
          "detail": "A usable iron_ore source block is found.",
          "rawCommand": "!searchForBlock(\"iron_ore\", 511)",
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            11
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!searchForBlock(\"iron_ore\", 511)"
          ],
          "skills": [
            {
              "command": "searchForBlock",
              "args": [
                "iron_ore",
                511
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "A usable iron_ore source block is found.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "No reachable iron_ore source is found.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:collect_iron_ore",
          "redEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            11
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "search:search_iron_ore",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_furnace"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_iron_ore",
            "agent:andy:chain-node:task-flint-and-steel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 11,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:collect_iron_ore",
          "type": "collect",
          "category": "collect",
          "label": "collect iron ore x1",
          "originalLabel": "collect iron ore x1",
          "name": "collect iron ore x1",
          "detail": "inventory raw_iron gained >= 1",
          "rawCommand": "!collectBlocks(\"iron_ore\", 1)",
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            12
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!collectBlocks(\"iron_ore\", 1)"
          ],
          "skills": [
            {
              "command": "collectBlocks",
              "args": [
                "iron_ore",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory raw_iron gained >= 1",
          "repeatCondition": "inventory progress increased but target is not reached",
          "repairCondition": "searchForBlock(\"iron_ore\") again, reposition, then retry collect x1",
          "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "failureCondition": "collect macro cannot verify required inventory gain after attempts/repairs.",
          "failureRepairStrategy": "searchForBlock(\"iron_ore\") again, reposition, then retry collect x1",
          "blueEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:smelt_raw_iron",
          "redEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": 1,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            12
          ],
          "macro": {
            "type": "collect",
            "item": "iron_ore",
            "blockToBreak": "iron_ore",
            "block_to_break": "iron_ore",
            "verifyItem": "raw_iron",
            "verify_item": "raw_iron",
            "inventoryItemToVerify": "raw_iron",
            "targetCount": 1,
            "target_count": 1,
            "successMode": "gain",
            "pureActionCommand": "!collectBlocks(\"iron_ore\", 1)",
            "pure_command": "!collectBlocks(\"iron_ore\", 1)",
            "numericalLabel": "1",
            "verifierLabel": "inventory raw_iron increased",
            "successCondition": "inventory raw_iron gained >= 1",
            "repeatCondition": "inventory progress increased but target is not reached",
            "repairCondition": "searchForBlock(\"iron_ore\") again, reposition, then retry collect x1",
            "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
            "normalizedVisualLabel": "collect iron ore",
            "visualFamilyKey": "collect:iron_ore",
            "displayQuantity": "x1",
            "currentCounter": null
          },
          "normalizedVisualLabel": "collect iron ore",
          "visualFamilyKey": "collect:iron_ore",
          "displayQuantity": "x1",
          "itemName": "raw_iron",
          "blockToBreak": "iron_ore",
          "verifyItem": "raw_iron",
          "targetCount": 1,
          "currentCounter": null,
          "pureActionCommand": "!collectBlocks(\"iron_ore\", 1)",
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:search_iron_ore"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:smelt_raw_iron",
            "agent:andy:chain-node:task-flint-and-steel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 12,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:smelt_raw_iron",
          "type": "smelt",
          "category": "smelt",
          "label": "smelt raw iron x1",
          "originalLabel": "smelt raw iron x1",
          "name": "smelt raw iron x1",
          "detail": "inventory iron_ingot increased by 1 or contains at least 1",
          "rawCommand": "!smeltItem(\"raw_iron\", 1)",
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            13
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!smeltItem(\"raw_iron\", 1)"
          ],
          "skills": [
            {
              "command": "smeltItem",
              "args": [
                "raw_iron",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [
            "raw_iron"
          ],
          "successCondition": "inventory iron_ingot increased by 1 or contains at least 1",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "iron_ingot is not verified after smelting raw_iron.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:instruction-ref:craft_stone_shovel:task_stone_shovel_v1",
          "redEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "storedOutputs": [
            "iron_ingot"
          ],
          "outputItem": "iron_ingot",
          "requiredQuantity": 1,
          "targetItem": "iron_ingot",
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            13
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "smelt:smelt_raw_iron_x1",
          "displayQuantity": null,
          "itemName": "iron_ingot",
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_iron_ore"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:instruction-ref:craft_stone_shovel:task_stone_shovel_v1",
            "agent:andy:chain-node:task-flint-and-steel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 13,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:instruction-ref:craft_stone_shovel:task_stone_shovel_v1",
          "type": "instruction",
          "category": "instruction",
          "label": "craft a stone shovel",
          "originalLabel": "craft a stone shovel",
          "name": "craft a stone shovel",
          "detail": "inventory contains stone_shovel; if missing, the craft a stone shovel chain succeeds and inventory is re-verified.",
          "rawCommand": "!runChain(\"craft a stone shovel\")",
          "instructionName": "craft a stone shovel",
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            14
          ],
          "executable": true,
          "executableCommands": [
            "!runChain(\"craft a stone shovel\")"
          ],
          "skills": [
            {
              "command": "runChain",
              "args": [
                "craft a stone shovel"
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory contains stone_shovel; if missing, the craft a stone shovel chain succeeds and inventory is re-verified.",
          "failureCondition": "stone_shovel is still missing after the craft a stone shovel chain, or no shovel chain can execute.",
          "blueEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:search_gravel",
          "redEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "subchainReference": true,
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1",
          "canonicalInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1",
          "visualFamilyKey": "instruction-reference:task-flint-and-steel-v1:craft_stone_shovel",
          "subchainCalls": [
            {
              "subchain": true,
              "edgeKind": "subchain",
              "label": "runChain",
              "command": "!runChain(\"craft a stone shovel\")",
              "callsChain": "craft a stone shovel",
              "targetChainName": "craft a stone shovel",
              "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1",
              "visualTarget": "agent:andy:instruction:task-stone-shovel-v1"
            }
          ],
          "hardFields": [
            "successCondition",
            "failureCondition"
          ],
          "softFields": [
            "instructionName",
            "subchainCalls"
          ],
          "semanticConnections": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:smelt_raw_iron"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:search_gravel",
            "agent:andy:chain-node:task-flint-and-steel-v1:failure",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "expandsTo": [],
          "depth": 14,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:search_gravel",
          "type": "search",
          "category": "search",
          "label": "search gravel",
          "originalLabel": "search gravel",
          "name": "search gravel",
          "detail": "A usable gravel source block is found.",
          "rawCommand": "!searchForBlock(\"gravel\", 511)",
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            15
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!searchForBlock(\"gravel\", 511)"
          ],
          "skills": [
            {
              "command": "searchForBlock",
              "args": [
                "gravel",
                511
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "A usable gravel source block is found.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "No reachable gravel source is found.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:collect_gravel_once",
          "redEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            15
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "search:search_gravel",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:instruction-ref:craft_stone_shovel:task_stone_shovel_v1"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_gravel_once",
            "agent:andy:chain-node:task-flint-and-steel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 15,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:collect_gravel_once",
          "type": "collect",
          "category": "collect",
          "label": "collect gravel x1",
          "originalLabel": "collect gravel x1",
          "name": "collect gravel x1",
          "detail": "one gravel-breaking attempt completed",
          "rawCommand": "!collectBlocks(\"gravel\", 1)",
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            16
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!collectBlocks(\"gravel\", 1)"
          ],
          "skills": [
            {
              "command": "collectBlocks",
              "args": [
                "gravel",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "one gravel-breaking attempt completed",
          "repeatCondition": "inventory progress increased but target is not reached",
          "repairCondition": "searchForBlock(\"gravel\") again, reposition, then retry collect x1",
          "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "failureCondition": "gravel attempt command fails or flintAttempts exceeds 40",
          "failureRepairStrategy": "searchForBlock(\"gravel\") again, reposition, then retry collect x1",
          "blueEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:flint_appeared",
          "redEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "storedOutputs": [
            "flintAttempts"
          ],
          "outputItem": null,
          "requiredQuantity": 1,
          "targetItem": "flint",
          "maxAttempts": 40,
          "signalModeSupported": [
            "S"
          ],
          "sourceActionIndices": [
            16
          ],
          "macro": {
            "type": "collect",
            "item": "gravel",
            "blockToBreak": "gravel",
            "block_to_break": "gravel",
            "verifyItem": "gravel",
            "verify_item": "gravel",
            "inventoryItemToVerify": "gravel",
            "targetCount": 1,
            "target_count": 1,
            "successMode": "gain",
            "pureActionCommand": "!collectBlocks(\"gravel\", 1)",
            "pure_command": "!collectBlocks(\"gravel\", 1)",
            "numericalLabel": "1",
            "verifierLabel": "inventory gravel increased",
            "successCondition": "inventory gravel gained >= 1",
            "repeatCondition": "inventory progress increased but target is not reached",
            "repairCondition": "searchForBlock(\"gravel\") again, reposition, then retry collect x1",
            "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
            "normalizedVisualLabel": "collect gravel",
            "visualFamilyKey": "collect:gravel",
            "displayQuantity": "x1",
            "currentCounter": null
          },
          "normalizedVisualLabel": "collect gravel",
          "visualFamilyKey": "collect:gravel",
          "displayQuantity": "x1",
          "itemName": "gravel",
          "blockToBreak": "gravel",
          "verifyItem": "gravel",
          "targetCount": 1,
          "currentCounter": null,
          "pureActionCommand": "!collectBlocks(\"gravel\", 1)",
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:search_gravel",
            "agent:andy:chain-node:task-flint-and-steel-v1:flint_appeared"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:flint_appeared",
            "agent:andy:chain-node:task-flint-and-steel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 16,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:flint_appeared",
          "type": "verifier",
          "category": "verifier",
          "label": "flint appeared?",
          "originalLabel": "flint appeared?",
          "name": "flint appeared?",
          "detail": "inventory flint >= 1",
          "rawCommand": "",
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            17
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "flint_loop.verify_flint",
              "args": []
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory flint >= 1",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": "inventory flint < 1 and flintAttempts < 40; after 40 attempts fire red edge to failure",
          "failureCondition": "inventory flint < 1 and flintAttempts < 40; after 40 attempts fire red edge to failure",
          "failureRepairStrategy": "inventory flint < 1 and flintAttempts < 40; after 40 attempts fire red edge to failure",
          "blueEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:craft_flint_and_steel",
          "redEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:collect_gravel_once",
          "storedOutputs": [
            "flintAttempts",
            "flint"
          ],
          "outputItem": "flint",
          "requiredQuantity": 1,
          "targetItem": "flint",
          "maxAttempts": 40,
          "signalModeSupported": [
            "P"
          ],
          "sourceActionIndices": [
            17
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "verifier:flint_appeared",
          "displayQuantity": null,
          "itemName": "flint",
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "skills",
            "successCondition"
          ],
          "softFields": [
            "failureCondition",
            "storedOutputs"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_gravel_once"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_flint_and_steel",
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_gravel_once"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 17,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_flint_and_steel",
          "type": "craft",
          "category": "craft",
          "label": "craft flint and steel x1",
          "originalLabel": "craft flint and steel x1",
          "name": "craft flint and steel x1",
          "detail": "inventory flint_and_steel increased by 1 or contains at least 1",
          "rawCommand": "!craftRecipe(\"flint_and_steel\", 1)",
          "activationCount": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "depths": [
            18
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"flint_and_steel\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "flint_and_steel",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory flint_and_steel increased by 1 or contains at least 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureCondition": "inventory flint_and_steel target is not verified after crafting or repair attempts fail.",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "storedOutputs": [
            "flint_and_steel"
          ],
          "outputItem": "flint_and_steel",
          "requiredQuantity": 1,
          "targetItem": "flint_and_steel",
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            18
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:craft_flint_and_steel_x1",
          "displayQuantity": null,
          "itemName": "flint_and_steel",
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:flint_appeared"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 18,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:goal-build-nether-portal-from-lava-pool",
          "type": "instruction",
          "label": "GOAL build_nether_portal_from_lava_pool",
          "originalLabel": "GOAL build_nether_portal_from_lava_pool",
          "name": "GOAL build_nether_portal_from_lava_pool",
          "detail": "GOAL build_nether_portal_from_lava_pool",
          "instructionName": "GOAL build_nether_portal_from_lava_pool",
          "goalName": "GOAL build_nether_portal_from_lava_pool",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "goal-build-nether-portal-from-lava-pool"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:instruction-ref:find_portal_lava_anchor:goal_find_portal_lava_anchor_v1"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:instruction-ref:find_portal_lava_anchor:goal_find_portal_lava_anchor_v1",
          "redEdgeTarget": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
          "visualFamilyKey": "instruction:goal-build-nether-portal-from-lava-pool",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:build_nether_portal_from_lava_pool:goal_build_nether_portal_from_lava_pool"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
            "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:instruction-ref:find_portal_lava_anchor:goal_find_portal_lava_anchor_v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [
            {
              "subchain": true,
              "edgeKind": "subchain",
              "label": "runChain",
              "command": "!runChain(\"find portal lava anchor\")",
              "callsChain": "find portal lava anchor",
              "targetChainName": "find portal lava anchor",
              "targetInstructionNodeId": "agent:andy:instruction:goal-find-portal-lava-anchor-v1",
              "visualTarget": "agent:andy:instruction:goal-find-portal-lava-anchor-v1"
            }
          ],
          "visualPosition": {
            "x": 159.70773919534,
            "y": 1695.0219710782071
          },
          "editorEdited": true,
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "goal-build-nether-portal-from-lava-pool"
          ],
          "depths": [
            5
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [],
          "lastDecodedReason": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:goal-build-nether-portal-from-lava-pool",
            "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:instruction-ref:find_portal_lava_anchor:goal_find_portal_lava_anchor_v1",
            "agent:andy:unit:87d60130ab1f",
            "agent:andy:unit:2d67dcbedd53",
            "agent:andy:unit:97a121de02f4"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 5,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:instruction-ref:find_portal_lava_anchor:goal_find_portal_lava_anchor_v1",
          "type": "instruction",
          "category": "instruction",
          "label": "find portal lava anchor",
          "originalLabel": "find portal lava anchor",
          "name": "find portal lava anchor",
          "detail": "Run instruction chain find portal lava anchor.",
          "rawCommand": "!runChain(\"find portal lava anchor\")",
          "instructionName": "find portal lava anchor",
          "activationCount": 1,
          "chainIds": [
            "goal-build-nether-portal-from-lava-pool"
          ],
          "depths": [
            1
          ],
          "executable": true,
          "executableCommands": [
            "!runChain(\"find portal lava anchor\")"
          ],
          "skills": [
            {
              "command": "runChain",
              "args": [
                "find portal lava anchor"
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "expandsTo": [],
          "requiredItems": [],
          "successCondition": "Instruction chain find portal lava anchor completes successfully.",
          "failureCondition": "Instruction chain find portal lava anchor fails.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
          "subchainReference": true,
          "callsChain": "find portal lava anchor",
          "targetChainName": "find portal lava anchor",
          "targetInstructionNodeId": "agent:andy:instruction:goal-find-portal-lava-anchor-v1",
          "canonicalInstructionNodeId": "agent:andy:instruction:goal-find-portal-lava-anchor-v1",
          "visualFamilyKey": "instruction-reference:goal-build-nether-portal-from-lava-pool:goal-find-portal-lava-anchor-v1",
          "subchainCalls": [
            {
              "subchain": true,
              "edgeKind": "subchain",
              "label": "runChain",
              "command": "!runChain(\"find portal lava anchor\")",
              "callsChain": "find portal lava anchor",
              "targetChainName": "find portal lava anchor",
              "targetInstructionNodeId": "agent:andy:instruction:goal-find-portal-lava-anchor-v1",
              "visualTarget": "agent:andy:instruction:goal-find-portal-lava-anchor-v1"
            }
          ],
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:goal-build-nether-portal-from-lava-pool"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
            "agent:andy:instruction:goal-find-portal-lava-anchor-v1",
            "agent:andy:unit:87d60130ab1f"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "visualPosition": {
            "x": 375.95301745799645,
            "y": 1095.7056430387106
          },
          "editorEdited": true,
          "depth": 1,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:87d60130ab1f",
          "type": "memory-unit",
          "label": "generate rotated portal log",
          "originalLabel": "generate rotated portal log",
          "name": "generate rotated portal log",
          "detail": "Generate tempreplay.txt from portal template.txt using the stored lava-pool anchor.",
          "rawCommand": "!rotatifyPortalLogFromAnchor(\"portal_template.txt\", \"tempreplay.txt\")",
          "category": "system",
          "activationCount": 1,
          "chainIds": [
            "goal-build-nether-portal-from-lava-pool"
          ],
          "depths": [
            2
          ],
          "feedback": "Curated seed step from the lava-pool Nether portal casting goal.",
          "executable": true,
          "executableCommands": [
            "!rotatifyPortalLogFromAnchor(\"portal_template.txt\", \"tempreplay.txt\")"
          ],
          "skills": [
            {
              "command": "rotatifyPortalLogFromAnchor",
              "args": [
                "portal_template.txt",
                "tempreplay.txt"
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "Command feedback must complete without failure markers.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            2
          ],
          "failureCondition": "Fire red dotted edge if command feedback fails.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "system:87d60130ab1f",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:instruction-ref:find_portal_lava_anchor:goal_find_portal_lava_anchor_v1"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
            "agent:andy:unit:2d67dcbedd53"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 2,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:2d67dcbedd53",
          "type": "memory-unit",
          "label": "replay portal log",
          "originalLabel": "replay portal log",
          "name": "replay portal log",
          "detail": "Replay ACTION log tempreplay.txt.",
          "rawCommand": "!replayLog(\"tempreplay.txt\")",
          "category": "system",
          "activationCount": 1,
          "chainIds": [
            "goal-build-nether-portal-from-lava-pool"
          ],
          "depths": [
            3
          ],
          "feedback": "Curated seed step from the lava-pool Nether portal casting goal.",
          "executable": true,
          "executableCommands": [
            "!replayLog(\"tempreplay.txt\")"
          ],
          "skills": [
            {
              "command": "replayLog",
              "args": [
                "tempreplay.txt"
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "Command feedback must complete without failure markers.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            3
          ],
          "failureCondition": "Fire red dotted edge if command feedback fails.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "system:2d67dcbedd53",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:87d60130ab1f"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
            "agent:andy:unit:97a121de02f4"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "visualPosition": {
            "x": 765.7200966934486,
            "y": 1093.8936170491238
          },
          "editorEdited": true,
          "expandsTo": [],
          "depth": 3,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:unit:97a121de02f4",
          "type": "memory-unit",
          "label": "verify nether portal",
          "originalLabel": "verify nether portal",
          "name": "verify nether portal",
          "detail": "Verify that a nether_portal block exists near the stored lava-pool anchor.",
          "rawCommand": "!verifyNetherPortalNearAnchor()",
          "category": "system",
          "activationCount": 1,
          "chainIds": [
            "goal-build-nether-portal-from-lava-pool"
          ],
          "depths": [
            4
          ],
          "feedback": "Curated seed step from the lava-pool Nether portal casting goal.",
          "executable": true,
          "executableCommands": [
            "!verifyNetherPortalNearAnchor()"
          ],
          "skills": [
            {
              "command": "verifyNetherPortalNearAnchor",
              "args": [],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "Command feedback must complete without failure markers.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "macro": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "sourceActionIndices": [
            4
          ],
          "failureCondition": "Fire red dotted edge if command feedback fails.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
          "normalizedVisualLabel": null,
          "visualFamilyKey": "system:97a121de02f4",
          "displayQuantity": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:unit:2d67dcbedd53"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure"
          ],
          "macroRole": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 4,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:goal-find-portal-lava-anchor-v1",
          "type": "instruction",
          "label": "find portal lava anchor",
          "originalLabel": "find portal lava anchor",
          "name": "find portal lava anchor",
          "detail": "find portal lava anchor",
          "instructionName": "find portal lava anchor",
          "goalName": "find portal lava anchor",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
          "redEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "visualFamilyKey": "instruction:goal-find-portal-lava-anchor-v1",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:instruction-ref:find_portal_lava_anchor:goal_find_portal_lava_anchor_v1"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "visualPosition": {
            "x": 191.92156899643456,
            "y": 1235.6868360908898
          },
          "editorEdited": true,
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ],
          "depths": [
            15
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [],
          "lastDecodedReason": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:goal-find-portal-lava-anchor-v1",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:move_search_again",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:go_to_nearest_safe_block",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_anchor_direction",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_helper_direction",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:choose_pin_lava",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:map_anchor_direction_to_rot",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:store_portal_anchor_output"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 15,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
          "type": "search",
          "category": "search",
          "label": "search lava",
          "originalLabel": "search lava",
          "name": "search lava",
          "detail": "An unignored surface source lava coordinate with air above is found and stored as lava_pool_candidate.",
          "rawCommand": "!searchForBlock(\"lava\", 511)",
          "activationCount": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ],
          "depths": [
            1
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!searchForBlock(\"lava\", 511)"
          ],
          "skills": [
            {
              "command": "searchForBlock",
              "args": [
                "lava",
                511
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "An unignored surface source lava coordinate with air above is found and stored as lava_pool_candidate.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "No unignored surface source lava can be found within search range.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:verify_lava_pool",
          "redEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:move_search_again",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            1
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "search:search_lava",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:instruction:goal-find-portal-lava-anchor-v1",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:move_search_again",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:verify_lava_pool",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:locate_the_anchor",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_lava_surface_block",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:flood_fill_lava_pool_map",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:identify_edge_lava",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_4_consecutive_edge_lava_blocks"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:verify_lava_pool",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:move_search_again"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 1,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:move_search_again",
          "type": "movement",
          "category": "movement",
          "label": "move/search again",
          "originalLabel": "move/search again",
          "name": "move/search again",
          "detail": "Andy moves roughly 100 blocks away to search a new area.",
          "rawCommand": "!moveAway(100)",
          "activationCount": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ],
          "depths": [
            2
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!moveAway(100)"
          ],
          "skills": [
            {
              "command": "moveAway",
              "args": [
                100
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "Andy moves roughly 100 blocks away to search a new area.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "Movement/search repair fails or retry limit is exceeded.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
          "redEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            2
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "movement:move_search_again",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "visualPosition": {
            "x": 479.7879888801002,
            "y": 1409.4996631729382
          },
          "editorEdited": true,
          "expandsTo": [],
          "depth": 2,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:verify_lava_pool",
          "type": "verifier",
          "category": "verifier",
          "label": "verify lava pool",
          "originalLabel": "verify lava pool",
          "name": "verify lava pool",
          "detail": "Connected same-Y lava flood fill has at least 4 blocks and yields a valid 4-edge-lava anchor line.",
          "rawCommand": "",
          "activationCount": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ],
          "depths": [
            3
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "lava_anchor.verify_lava_pool",
              "args": []
            }
          ],
          "requiredItems": [],
          "successCondition": "Connected same-Y lava flood fill has at least 4 blocks and yields a valid 4-edge-lava anchor line.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": "Connected lava pool is too small or has no valid 4-edge-lava line; scanned lava is ignored.",
          "failureCondition": "Connected lava pool is too small or has no valid 4-edge-lava line; scanned lava is ignored.",
          "failureRepairStrategy": "Connected lava pool is too small or has no valid 4-edge-lava line; scanned lava is ignored.",
          "blueEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:go_to_nearest_safe_block",
          "redEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
          "storedOutputs": [
            "lava_pool_candidate",
            "neighbor_lava_count",
            "lava_pool_blocks",
            "candidate_lava_line"
          ],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            3
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "verifier:verify_lava_pool",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "skills",
            "successCondition"
          ],
          "softFields": [
            "failureCondition",
            "storedOutputs"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:go_to_nearest_safe_block",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "visualPosition": {
            "x": 567.1000811746696,
            "y": 1240.222198702401
          },
          "editorEdited": true,
          "expandsTo": [],
          "depth": 3,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:go_to_nearest_safe_block",
          "type": "movement",
          "category": "movement",
          "label": "go to nearest safe block",
          "originalLabel": "go to nearest safe block",
          "name": "go to nearest safe block",
          "detail": "A nearby solid support with air for feet/head is found and reached.",
          "rawCommand": "",
          "activationCount": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ],
          "depths": [
            4
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "lava_anchor.go_to_nearest_safe_block",
              "args": []
            }
          ],
          "requiredItems": [],
          "successCondition": "A nearby solid support with air for feet/head is found and reached.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": "No safe reachable stand position is found near the pool.",
          "failureCondition": "No safe reachable stand position is found near the pool.",
          "failureRepairStrategy": "No safe reachable stand position is found near the pool.",
          "blueEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:locate_the_anchor",
          "redEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "storedOutputs": [
            "portal_safe_stand",
            "lava_pool_safe_position"
          ],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            4
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "movement:go_to_nearest_safe_block",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "skills",
            "successCondition"
          ],
          "softFields": [
            "failureCondition",
            "storedOutputs"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:verify_lava_pool"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:locate_the_anchor",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "visualPosition": {
            "x": 771.5450418664067,
            "y": 1365.957433080428
          },
          "editorEdited": true,
          "expandsTo": [],
          "depth": 4,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:locate_the_anchor",
          "type": "instruction",
          "category": "instruction",
          "label": "locate the anchor",
          "originalLabel": "locate the anchor",
          "name": "locate the anchor",
          "detail": "All anchor-location child nodes complete successfully.",
          "rawCommand": "",
          "activationCount": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ],
          "depths": [
            5
          ],
          "feedback": "",
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "requiredItems": [],
          "successCondition": "All anchor-location child nodes complete successfully.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": "Any child spatial-analysis node fails.",
          "failureCondition": "Any child spatial-analysis node fails.",
          "failureRepairStrategy": "Any child spatial-analysis node fails.",
          "blueEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_lava_surface_block",
          "redEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            5
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "instruction:locate_the_anchor",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "failureCondition",
            "storedOutputs"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:go_to_nearest_safe_block"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_lava_surface_block",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "visualPosition": {
            "x": 901.8074201930851,
            "y": 1485.700356218228
          },
          "editorEdited": true,
          "expandsTo": [],
          "depth": 5,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_lava_surface_block",
          "type": "spatial_analysis",
          "category": "spatial-analysis",
          "label": "find lava surface block",
          "originalLabel": "find lava surface block",
          "name": "find lava surface block",
          "detail": "A connected source lava block with air above is found.",
          "rawCommand": "",
          "activationCount": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ],
          "depths": [
            6
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "lava_anchor.find_lava_surface_block",
              "args": []
            }
          ],
          "requiredItems": [],
          "successCondition": "A connected source lava block with air above is found.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": "No accessible surface lava is found in the candidate pool.",
          "failureCondition": "No accessible surface lava is found in the candidate pool.",
          "failureRepairStrategy": "No accessible surface lava is found in the candidate pool.",
          "blueEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:flood_fill_lava_pool_map",
          "redEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
          "storedOutputs": [
            "lava_surface_block"
          ],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            6
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "spatial-analysis:find_lava_surface_block",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "skills",
            "successCondition"
          ],
          "softFields": [
            "failureCondition",
            "storedOutputs"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:locate_the_anchor"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:flood_fill_lava_pool_map",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "visualPosition": {
            "x": 1213.4262475484454,
            "y": 1403.9923855228385
          },
          "editorEdited": true,
          "expandsTo": [],
          "depth": 6,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:flood_fill_lava_pool_map",
          "type": "spatial_analysis",
          "category": "spatial-analysis",
          "label": "flood-fill lava pool map",
          "originalLabel": "flood-fill lava pool map",
          "name": "flood-fill lava pool map",
          "detail": "Virus spread maps connected same-elevation source lava blocks.",
          "rawCommand": "",
          "activationCount": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ],
          "depths": [
            7
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "lava_anchor.flood_fill_lava_pool_map",
              "args": []
            }
          ],
          "requiredItems": [],
          "successCondition": "Virus spread maps connected same-elevation source lava blocks.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": "Flood fill produces too few connected lava blocks.",
          "failureCondition": "Flood fill produces too few connected lava blocks.",
          "failureRepairStrategy": "Flood fill produces too few connected lava blocks.",
          "blueEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:identify_edge_lava",
          "redEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
          "storedOutputs": [
            "lava_pool_blocks",
            "flood_fill_count"
          ],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            7
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "spatial-analysis:flood_fill_lava_pool_map",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "skills",
            "successCondition"
          ],
          "softFields": [
            "failureCondition",
            "storedOutputs"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_lava_surface_block"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:identify_edge_lava",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "visualPosition": {
            "x": 1410,
            "y": 1250.6992730155491
          },
          "editorEdited": true,
          "expandsTo": [],
          "depth": 7,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:identify_edge_lava",
          "type": "spatial_analysis",
          "category": "spatial-analysis",
          "label": "identify edge lava",
          "originalLabel": "identify edge lava",
          "name": "identify edge lava",
          "detail": "At least one pool lava block has a horizontal non-lava neighbor.",
          "rawCommand": "",
          "activationCount": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ],
          "depths": [
            8
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "lava_anchor.identify_edge_lava",
              "args": []
            }
          ],
          "requiredItems": [],
          "successCondition": "At least one pool lava block has a horizontal non-lava neighbor.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": "No edge lava can be identified.",
          "failureCondition": "No edge lava can be identified.",
          "failureRepairStrategy": "No edge lava can be identified.",
          "blueEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_4_consecutive_edge_lava_blocks",
          "redEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
          "storedOutputs": [
            "edge_lava_blocks",
            "edge_lava_count"
          ],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            8
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "spatial-analysis:identify_edge_lava",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "skills",
            "successCondition"
          ],
          "softFields": [
            "failureCondition",
            "storedOutputs"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:flood_fill_lava_pool_map"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_4_consecutive_edge_lava_blocks",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "visualPosition": {
            "x": 1621.4562362932395,
            "y": 1363.6458574545754
          },
          "editorEdited": true,
          "expandsTo": [],
          "depth": 8,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_4_consecutive_edge_lava_blocks",
          "type": "spatial_analysis",
          "category": "spatial-analysis",
          "label": "find 4 consecutive edge lava blocks",
          "originalLabel": "find 4 consecutive edge lava blocks",
          "name": "find 4 consecutive edge lava blocks",
          "detail": "Four consecutive edge lava blocks are found in a straight X/Z line.",
          "rawCommand": "",
          "activationCount": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ],
          "depths": [
            9
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "lava_anchor.find_4_consecutive_edge_lava_blocks",
              "args": []
            }
          ],
          "requiredItems": [],
          "successCondition": "Four consecutive edge lava blocks are found in a straight X/Z line.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": "No valid 4-edge-lava line is found.",
          "failureCondition": "No valid 4-edge-lava line is found.",
          "failureRepairStrategy": "No valid 4-edge-lava line is found.",
          "blueEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_anchor_direction",
          "redEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
          "storedOutputs": [
            "candidate_lava_line"
          ],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            9
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "spatial-analysis:find_4_consecutive_edge_lava_blocks",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "skills",
            "successCondition"
          ],
          "softFields": [
            "failureCondition",
            "storedOutputs"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:identify_edge_lava"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_anchor_direction",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "visualPosition": {
            "x": 1837.779260878047,
            "y": 1285.0164838303692
          },
          "editorEdited": true,
          "expandsTo": [],
          "depth": 9,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_anchor_direction",
          "type": "spatial_analysis",
          "category": "spatial-analysis",
          "label": "compute anchor direction",
          "originalLabel": "compute anchor direction",
          "name": "compute anchor direction",
          "detail": "The outside solid/non-lava direction is computed from edge side.",
          "rawCommand": "",
          "activationCount": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ],
          "depths": [
            10
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "lava_anchor.compute_anchor_direction",
              "args": []
            }
          ],
          "requiredItems": [],
          "successCondition": "The outside solid/non-lava direction is computed from edge side.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": "No stable outside direction can be computed.",
          "failureCondition": "No stable outside direction can be computed.",
          "failureRepairStrategy": "No stable outside direction can be computed.",
          "blueEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_helper_direction",
          "redEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "storedOutputs": [
            "anchor_direction"
          ],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            10
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "spatial-analysis:compute_anchor_direction",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "skills",
            "successCondition"
          ],
          "softFields": [
            "failureCondition",
            "storedOutputs"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_4_consecutive_edge_lava_blocks"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_helper_direction",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 10,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_helper_direction",
          "type": "spatial_analysis",
          "category": "spatial-analysis",
          "label": "compute helper direction",
          "originalLabel": "compute helper direction",
          "name": "compute helper direction",
          "detail": "anchor_direction is rotated +90 degrees horizontally.",
          "rawCommand": "",
          "activationCount": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ],
          "depths": [
            11
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "lava_anchor.compute_helper_direction",
              "args": []
            }
          ],
          "requiredItems": [],
          "successCondition": "anchor_direction is rotated +90 degrees horizontally.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": "anchor_direction is missing or invalid.",
          "failureCondition": "anchor_direction is missing or invalid.",
          "failureRepairStrategy": "anchor_direction is missing or invalid.",
          "blueEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:choose_pin_lava",
          "redEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "storedOutputs": [
            "helper_direction"
          ],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            11
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "spatial-analysis:compute_helper_direction",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "skills",
            "successCondition"
          ],
          "softFields": [
            "failureCondition",
            "storedOutputs"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_anchor_direction"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:choose_pin_lava",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 11,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:choose_pin_lava",
          "type": "coordinate_extract",
          "category": "coordinate-extract",
          "label": "choose pin lava",
          "originalLabel": "choose pin lava",
          "name": "choose pin lava",
          "detail": "The third lava block along helper direction is selected as pin.",
          "rawCommand": "",
          "activationCount": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ],
          "depths": [
            12
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "lava_anchor.choose_pin_lava",
              "args": []
            }
          ],
          "requiredItems": [],
          "successCondition": "The third lava block along helper direction is selected as pin.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": "Candidate line cannot be sorted or has fewer than four blocks.",
          "failureCondition": "Candidate line cannot be sorted or has fewer than four blocks.",
          "failureRepairStrategy": "Candidate line cannot be sorted or has fewer than four blocks.",
          "blueEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:map_anchor_direction_to_rot",
          "redEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "storedOutputs": [
            "portal_anchor_pin"
          ],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            12
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "coordinate-extract:choose_pin_lava",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "skills",
            "successCondition"
          ],
          "softFields": [
            "failureCondition",
            "storedOutputs"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_helper_direction"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:map_anchor_direction_to_rot",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 12,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:map_anchor_direction_to_rot",
          "type": "coordinate_extract",
          "category": "coordinate-extract",
          "label": "map anchor direction to rot",
          "originalLabel": "map anchor direction to rot",
          "name": "map anchor direction to rot",
          "detail": "anchor_direction maps to rot 0|90|180|270.",
          "rawCommand": "",
          "activationCount": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ],
          "depths": [
            13
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "lava_anchor.map_anchor_direction_to_rot",
              "args": []
            }
          ],
          "requiredItems": [],
          "successCondition": "anchor_direction maps to rot 0|90|180|270.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": "anchor_direction has no rot mapping.",
          "failureCondition": "anchor_direction has no rot mapping.",
          "failureRepairStrategy": "anchor_direction has no rot mapping.",
          "blueEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:store_portal_anchor_output",
          "redEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "storedOutputs": [
            "portal_anchor_rot"
          ],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            13
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "coordinate-extract:map_anchor_direction_to_rot",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "skills",
            "successCondition"
          ],
          "softFields": [
            "failureCondition",
            "storedOutputs"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:choose_pin_lava"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:store_portal_anchor_output",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 13,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:store_portal_anchor_output",
          "type": "state_output",
          "category": "state-output",
          "label": "store portal anchor output",
          "originalLabel": "store portal anchor output",
          "name": "store portal anchor output",
          "detail": "portal_anchor_pin and portal_anchor_rot are stored in chain context.",
          "rawCommand": "",
          "activationCount": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ],
          "depths": [
            14
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "lava_anchor.store_portal_anchor_output",
              "args": []
            }
          ],
          "requiredItems": [],
          "successCondition": "portal_anchor_pin and portal_anchor_rot are stored in chain context.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": "pin or rot is missing.",
          "failureCondition": "pin or rot is missing.",
          "failureRepairStrategy": "pin or rot is missing.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "storedOutputs": [
            "portal_anchor_pin",
            "portal_anchor_rot"
          ],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            14
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "state-output:store_portal_anchor_output",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "skills",
            "successCondition"
          ],
          "softFields": [
            "failureCondition",
            "storedOutputs"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:map_anchor_direction_to_rot"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 14,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:goal-construct-nether-portal-v1",
          "type": "instruction",
          "label": "construct nether portal",
          "originalLabel": "construct nether portal",
          "name": "construct nether portal",
          "detail": "construct nether portal",
          "instructionName": "construct nether portal",
          "goalName": "construct nether portal",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:craft_water_bucket:task_water_bucket_v1"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:craft_water_bucket:task_water_bucket_v1",
          "redEdgeTarget": "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
          "visualFamilyKey": "instruction:goal-construct-nether-portal-v1",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:craft_water_bucket:task_water_bucket_v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ],
          "depths": [
            5
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [
            {
              "timestamp": "2026-06-01T20:32:45.411Z",
              "chain_id": "goal-construct-nether-portal-v1",
              "chain_name": "construct nether portal",
              "failed_node": "craft a water bucket",
              "failed_command": "!runChain(\"craft a water bucket\")",
              "raw_reason": "[RUN_CHAIN] chain=craft a water bucket | [RUN_CHAIN] chain_id=task-water-bucket-v1 traversal=replay_steps_order | [RUN_CHAIN] log=bots/andy/logs/chain_craft_a_water_bucket_2026-06-01T20-30-47-123Z.txt | [RUN_CHAIN] node=craft a water bucket type=instruction | [RUN_CHAIN] semantic node expands_to=chain:task-water-bucket-v1:step:001:48acaa32aa3b | [RUN_CHAIN] node=search oak log type=search | [RUN_CHAIN] executing command=!searchForBlock(\"oak_log\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=collect oak log x4 type=collect | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=failure | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!searchForBlock(\"oak_log\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!searchForBlock(\"oak_log\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!searchForBlock(\"oak_log\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=FAIL | [RUN_CHAIN] aborted at node=collect oak log x4 | [RUN_CHAIN] failed_command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] reason=maxNoProgressAttempts exceeded | [RUN_CHAIN] remaining=craft oak planks x4 -> craft crafting table x1 -> craft stick x1 -> craft wooden pickaxe x1 -> search stone -> collect stone x3 -> craft stone pickaxe x1 -> collect stone x8 -> craft furnace x1 -> search iron ore -> collect iron ore x3 -> place here furnace -> smelt item raw iron 3 -> craft bucket x1 -> search water -> use on bucket water -> failure",
              "reason_type": "missing_water_bucket",
              "source_node_id": "chain:goal-construct-nether-portal-v1:node:craft_water_bucket",
              "inventory_snapshot": {
                "oak_log": 3,
                "wheat_seeds": 1,
                "oak_planks": 2
              },
              "bot_position": {
                "x": 115,
                "y": 68,
                "z": 286
              },
              "recent_outputs": [
                "[RUN_CHAIN] chain=craft a water bucket | [RUN_CHAIN] chain_id=task-water-bucket-v1 traversal=replay_steps_order | [RUN_CHAIN] log=bots/andy/logs/chain_craft_a_water_bucket_2026-06-01T20-30-47-123Z.txt | [RUN_CHAIN] node=craft a water bucket type=instruction | [RUN_CHAIN] semantic node expands_to=chain:task-water-bucket-v1:step:001:48acaa32aa3b | [RUN_CHAIN] node=search oak log type=search | [RUN_CHAIN] executing command=!searchForBlock(\"oak_log\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=collect oak log x4 type=collect | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=failure | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!searchForBlock(\"oak_log\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!searchForBlock(\"oak_log\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!searchForBlock(\"oak_log\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=FAIL | [RUN_CHAIN] aborted at node=collect oak log x4 | [RUN_CHAIN] failed_command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] reason=maxNoProgressAttempts exceeded | [RUN_CHAIN] remaining=craft oak planks x4 -> craft crafting table x1 -> craft stick x1 -> craft wooden pickaxe x1 -> search stone -> collect stone x3 -> craft stone pickaxe x1 -> collect stone x8 -> craft furnace x1 -> search iron ore -> collect iron ore x3 -> place here furnace -> smelt item raw iron 3 -> craft bucket x1 -> search water -> use on bucket water -> failure"
              ]
            },
            {
              "timestamp": "2026-06-01T17:54:02.785Z",
              "chain_id": "goal-construct-nether-portal-v1",
              "chain_name": "construct nether portal",
              "failed_node": "craft a water bucket",
              "failed_command": "!runChain(\"craft a water bucket\")",
              "raw_reason": "[RUN_CHAIN] chain=craft a water bucket | [RUN_CHAIN] chain_id=task-water-bucket-v1 traversal=replay_steps_order | [RUN_CHAIN] log=bots/andy/logs/chain_craft_a_water_bucket_2026-06-01T17-48-29-868Z.txt | [RUN_CHAIN] node=craft a water bucket type=instruction | [RUN_CHAIN] semantic node expands_to=chain:task-water-bucket-v1:step:001:48acaa32aa3b | [RUN_CHAIN] node=search oak log type=search | [RUN_CHAIN] executing command=!searchForBlock(\"oak_log\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=collect oak log x4 type=collect | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=failure | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=failure | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=craft oak planks x4 type=craft | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=craft crafting table x1 type=craft | [RUN_CHAIN] executing command=!craftRecipe(\"crafting_table\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=craft stick x1 type=craft | [RUN_CHAIN] executing command=!craftRecipe(\"stick\", 1) | [RUN_CHAIN] command_feedback=failure | [RUN_CHAIN] executing command=!craftRecipe(\"oak_planks\", 2) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!craftRecipe(\"stick\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=craft wooden pickaxe x1 type=craft | [RUN_CHAIN] executing command=!craftRecipe(\"wooden_pickaxe\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=search stone type=search | [RUN_CHAIN] executing command=!searchForBlock(\"stone\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=collect stone x3 type=collect | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=craft stone pickaxe x1 type=craft | [RUN_CHAIN] executing command=!craftRecipe(\"stone_pickaxe\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=collect stone x8 type=collect | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=craft furnace x1 type=craft | [RUN_CHAIN] executing command=!craftRecipe(\"furnace\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=search iron ore type=search | [RUN_CHAIN] executing command=!searchForBlock(\"iron_ore\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=collect iron ore x3 type=collect | [RUN_CHAIN] executing command=!collectBlocks(\"iron_ore\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"iron_ore\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"iron_ore\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=place here furnace type=interact | [RUN_CHAIN] executing command=!placeHere(\"furnace\") | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=smelt item raw iron 3 type=system | [RUN_CHAIN] executing command=!smeltItem(\"raw_iron\", 3) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=craft bucket x1 type=craft | [RUN_CHAIN] executing command=!craftRecipe(\"bucket\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=search water type=search | [RUN_CHAIN] executing command=!searchForBlock(\"water\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=use on bucket water type=interact | [RUN_CHAIN] executing command=!useOn(\"bucket\", \"water\") | [RUN_CHAIN] command_feedback=failure | [RUN_CHAIN] node_state=FAIL | [RUN_CHAIN] aborted at node=use on bucket water | [RUN_CHAIN] failed_command=!useOn(\"bucket\", \"water\") | [RUN_CHAIN] reason=Action output: | Equipped bucket. | Cursor ray sees stone at [137,38,257]; still using bucket because fluids are not normal raycast blocks. | Bucket click did not collect water; trying to clear more visible space around the source. | Cleared more visible space around water by breaking stone at [140,38,257] from dry perch. | Equipped bucket. | Cursor ray sees stone at [137,38,257]; still using bucket because fluids are not normal raycast blocks. | Failed to collect water with bucket from [140,37,257]. |  | [RUN_CHAIN] remaining=failure",
              "reason_type": "missing_or_unusable_crafting_table",
              "source_node_id": "chain:goal-construct-nether-portal-v1:node:craft_water_bucket",
              "inventory_snapshot": {
                "cobblestone": 129,
                "bucket": 1,
                "white_bed": 1,
                "wooden_pickaxe": 1,
                "oak_planks": 3,
                "dirt": 15,
                "crafting_table": 1,
                "raw_iron": 1
              },
              "bot_position": {
                "x": 136,
                "y": 37,
                "z": 257
              },
              "recent_outputs": [
                "[RUN_CHAIN] chain=craft a water bucket | [RUN_CHAIN] chain_id=task-water-bucket-v1 traversal=replay_steps_order | [RUN_CHAIN] log=bots/andy/logs/chain_craft_a_water_bucket_2026-06-01T17-48-29-868Z.txt | [RUN_CHAIN] node=craft a water bucket type=instruction | [RUN_CHAIN] semantic node expands_to=chain:task-water-bucket-v1:step:001:48acaa32aa3b | [RUN_CHAIN] node=search oak log type=search | [RUN_CHAIN] executing command=!searchForBlock(\"oak_log\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=collect oak log x4 type=collect | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=failure | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=failure | [RUN_CHAIN] executing command=!collectBlocks(\"oak_log\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=craft oak planks x4 type=craft | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=craft crafting table x1 type=craft | [RUN_CHAIN] executing command=!craftRecipe(\"crafting_table\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=craft stick x1 type=craft | [RUN_CHAIN] executing command=!craftRecipe(\"stick\", 1) | [RUN_CHAIN] command_feedback=failure | [RUN_CHAIN] executing command=!craftRecipe(\"oak_planks\", 2) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!craftRecipe(\"stick\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=craft wooden pickaxe x1 type=craft | [RUN_CHAIN] executing command=!craftRecipe(\"wooden_pickaxe\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=search stone type=search | [RUN_CHAIN] executing command=!searchForBlock(\"stone\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=collect stone x3 type=collect | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=craft stone pickaxe x1 type=craft | [RUN_CHAIN] executing command=!craftRecipe(\"stone_pickaxe\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=collect stone x8 type=collect | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"stone\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=craft furnace x1 type=craft | [RUN_CHAIN] executing command=!craftRecipe(\"furnace\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=search iron ore type=search | [RUN_CHAIN] executing command=!searchForBlock(\"iron_ore\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=collect iron ore x3 type=collect | [RUN_CHAIN] executing command=!collectBlocks(\"iron_ore\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"iron_ore\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] executing command=!collectBlocks(\"iron_ore\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=place here furnace type=interact | [RUN_CHAIN] executing command=!placeHere(\"furnace\") | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=smelt item raw iron 3 type=system | [RUN_CHAIN] executing command=!smeltItem(\"raw_iron\", 3) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=craft bucket x1 type=craft | [RUN_CHAIN] executing command=!craftRecipe(\"bucket\", 1) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=search water type=search | [RUN_CHAIN] executing command=!searchForBlock(\"water\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=use on bucket water type=interact | [RUN_CHAIN] executing command=!useOn(\"bucket\", \"water\") | [RUN_CHAIN] command_feedback=failure | [RUN_CHAIN] node_state=FAIL | [RUN_CHAIN] aborted at node=use on bucket water | [RUN_CHAIN] failed_command=!useOn(\"bucket\", \"water\") | [RUN_CHAIN] reason=Action output: | Equipped bucket. | Cursor ray sees stone at [137,38,257]; still using bucket because fluids are not normal raycast blocks. | Bucket click did not collect water; trying to clear more visible space around the source. | Cleared more visible space around water by breaking stone at [140,38,257] from dry perch. | Equipped bucket. | Cursor ray sees stone at [137,38,257]; still using bucket because fluids are not normal raycast blocks. | Failed to collect water with bucket from [140,37,257]. |  | [RUN_CHAIN] remaining=failure"
              ]
            },
            {
              "timestamp": "2026-05-31T23:31:04.702Z",
              "chain_id": "goal-construct-nether-portal-v1",
              "chain_name": "construct nether portal",
              "failed_node": "craft a water bucket",
              "failed_command": "!runChain(\"craft a water bucket\")",
              "raw_reason": "[RUN_CHAIN] chain=craft a water bucket | [RUN_CHAIN] chain_id=task-water-bucket-v1 traversal=replay_steps_order | [RUN_CHAIN] log=bots/andy/logs/chain_craft_a_water_bucket_2026-05-31T23-31-04-621Z.txt | [RUN_CHAIN] node=craft a water bucket type=instruction | [RUN_CHAIN] semantic node expands_to=chain:task-water-bucket-v1:step:001:48acaa32aa3b | [RUN_CHAIN] node=search water type=search | [RUN_CHAIN] executing command=!searchForBlock(\"water\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=use on bucket water type=interact | [RUN_CHAIN] executing command=!useOn(\"bucket\", \"water\") | [RUN_CHAIN] command_feedback=failure | [RUN_CHAIN] node_state=FAIL | [RUN_CHAIN] aborted at node=use on bucket water | [RUN_CHAIN] failed_command=!useOn(\"bucket\", \"water\") | [RUN_CHAIN] reason=Action output: | No dry standing spot found near source water at [146,42,192]. | Could not find a dry reachable spot to collect water. |  | [RUN_CHAIN] remaining=failure",
              "reason_type": "missing_water_bucket",
              "source_node_id": "chain:goal-construct-nether-portal-v1:node:craft_water_bucket",
              "inventory_snapshot": {
                "oak_planks": 1,
                "bucket": 1,
                "stone_pickaxe": 1,
                "cobblestone": 11,
                "wooden_pickaxe": 1,
                "dirt": 8,
                "crafting_table": 2
              },
              "bot_position": {
                "x": 146,
                "y": 44,
                "z": 193
              },
              "recent_outputs": [
                "[RUN_CHAIN] chain=craft a water bucket | [RUN_CHAIN] chain_id=task-water-bucket-v1 traversal=replay_steps_order | [RUN_CHAIN] log=bots/andy/logs/chain_craft_a_water_bucket_2026-05-31T23-31-04-621Z.txt | [RUN_CHAIN] node=craft a water bucket type=instruction | [RUN_CHAIN] semantic node expands_to=chain:task-water-bucket-v1:step:001:48acaa32aa3b | [RUN_CHAIN] node=search water type=search | [RUN_CHAIN] executing command=!searchForBlock(\"water\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=use on bucket water type=interact | [RUN_CHAIN] executing command=!useOn(\"bucket\", \"water\") | [RUN_CHAIN] command_feedback=failure | [RUN_CHAIN] node_state=FAIL | [RUN_CHAIN] aborted at node=use on bucket water | [RUN_CHAIN] failed_command=!useOn(\"bucket\", \"water\") | [RUN_CHAIN] reason=Action output: | No dry standing spot found near source water at [146,42,192]. | Could not find a dry reachable spot to collect water. |  | [RUN_CHAIN] remaining=failure"
              ]
            },
            {
              "timestamp": "2026-05-31T23:30:54.136Z",
              "chain_id": "goal-construct-nether-portal-v1",
              "chain_name": "construct nether portal",
              "failed_node": "craft a water bucket",
              "failed_command": "!runChain(\"craft a water bucket\")",
              "raw_reason": "[RUN_CHAIN] chain=craft a water bucket | [RUN_CHAIN] chain_id=task-water-bucket-v1 traversal=replay_steps_order | [RUN_CHAIN] log=bots/andy/logs/chain_craft_a_water_bucket_2026-05-31T23-30-54-092Z.txt | [RUN_CHAIN] node=craft a water bucket type=instruction | [RUN_CHAIN] semantic node expands_to=chain:task-water-bucket-v1:step:001:48acaa32aa3b | [RUN_CHAIN] node=search water type=search | [RUN_CHAIN] executing command=!searchForBlock(\"water\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=use on bucket water type=interact | [RUN_CHAIN] executing command=!useOn(\"bucket\", \"water\") | [RUN_CHAIN] command_feedback=failure | [RUN_CHAIN] node_state=FAIL | [RUN_CHAIN] aborted at node=use on bucket water | [RUN_CHAIN] failed_command=!useOn(\"bucket\", \"water\") | [RUN_CHAIN] reason=Action output: | No dry standing spot found near source water at [146,42,192]. | Could not find a dry reachable spot to collect water. |  | [RUN_CHAIN] remaining=failure",
              "reason_type": "missing_water_bucket",
              "source_node_id": "chain:goal-construct-nether-portal-v1:node:craft_water_bucket",
              "inventory_snapshot": {
                "oak_planks": 1,
                "bucket": 1,
                "stone_pickaxe": 1,
                "cobblestone": 11,
                "wooden_pickaxe": 1,
                "dirt": 8,
                "crafting_table": 2
              },
              "bot_position": {
                "x": 146,
                "y": 43,
                "z": 195
              },
              "recent_outputs": [
                "[RUN_CHAIN] chain=craft a water bucket | [RUN_CHAIN] chain_id=task-water-bucket-v1 traversal=replay_steps_order | [RUN_CHAIN] log=bots/andy/logs/chain_craft_a_water_bucket_2026-05-31T23-30-54-092Z.txt | [RUN_CHAIN] node=craft a water bucket type=instruction | [RUN_CHAIN] semantic node expands_to=chain:task-water-bucket-v1:step:001:48acaa32aa3b | [RUN_CHAIN] node=search water type=search | [RUN_CHAIN] executing command=!searchForBlock(\"water\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=use on bucket water type=interact | [RUN_CHAIN] executing command=!useOn(\"bucket\", \"water\") | [RUN_CHAIN] command_feedback=failure | [RUN_CHAIN] node_state=FAIL | [RUN_CHAIN] aborted at node=use on bucket water | [RUN_CHAIN] failed_command=!useOn(\"bucket\", \"water\") | [RUN_CHAIN] reason=Action output: | No dry standing spot found near source water at [146,42,192]. | Could not find a dry reachable spot to collect water. |  | [RUN_CHAIN] remaining=failure"
              ]
            },
            {
              "timestamp": "2026-05-31T23:30:36.636Z",
              "chain_id": "goal-construct-nether-portal-v1",
              "chain_name": "construct nether portal",
              "failed_node": "craft a water bucket",
              "failed_command": "!runChain(\"craft a water bucket\")",
              "raw_reason": "[RUN_CHAIN] chain=craft a water bucket | [RUN_CHAIN] chain_id=task-water-bucket-v1 traversal=replay_steps_order | [RUN_CHAIN] log=bots/andy/logs/chain_craft_a_water_bucket_2026-05-31T23-30-36-550Z.txt | [RUN_CHAIN] node=craft a water bucket type=instruction | [RUN_CHAIN] semantic node expands_to=chain:task-water-bucket-v1:step:001:48acaa32aa3b | [RUN_CHAIN] node=search water type=search | [RUN_CHAIN] executing command=!searchForBlock(\"water\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=use on bucket water type=interact | [RUN_CHAIN] executing command=!useOn(\"bucket\", \"water\") | [RUN_CHAIN] command_feedback=failure | [RUN_CHAIN] node_state=FAIL | [RUN_CHAIN] aborted at node=use on bucket water | [RUN_CHAIN] failed_command=!useOn(\"bucket\", \"water\") | [RUN_CHAIN] reason=Action output: | No dry standing spot found near source water at [146,42,192]. | Could not find a dry reachable spot to collect water. |  | [RUN_CHAIN] remaining=failure",
              "reason_type": "missing_water_bucket",
              "source_node_id": "chain:goal-construct-nether-portal-v1:node:craft_water_bucket",
              "inventory_snapshot": {
                "oak_planks": 1,
                "bucket": 1,
                "stone_pickaxe": 1,
                "cobblestone": 11,
                "wooden_pickaxe": 1,
                "dirt": 8,
                "crafting_table": 2
              },
              "bot_position": {
                "x": 146,
                "y": 44,
                "z": 195
              },
              "recent_outputs": [
                "[RUN_CHAIN] chain=craft a water bucket | [RUN_CHAIN] chain_id=task-water-bucket-v1 traversal=replay_steps_order | [RUN_CHAIN] log=bots/andy/logs/chain_craft_a_water_bucket_2026-05-31T23-30-36-550Z.txt | [RUN_CHAIN] node=craft a water bucket type=instruction | [RUN_CHAIN] semantic node expands_to=chain:task-water-bucket-v1:step:001:48acaa32aa3b | [RUN_CHAIN] node=search water type=search | [RUN_CHAIN] executing command=!searchForBlock(\"water\", 511) | [RUN_CHAIN] command_feedback=success | [RUN_CHAIN] node_state=SUCCESS | [RUN_CHAIN] node=use on bucket water type=interact | [RUN_CHAIN] executing command=!useOn(\"bucket\", \"water\") | [RUN_CHAIN] command_feedback=failure | [RUN_CHAIN] node_state=FAIL | [RUN_CHAIN] aborted at node=use on bucket water | [RUN_CHAIN] failed_command=!useOn(\"bucket\", \"water\") | [RUN_CHAIN] reason=Action output: | No dry standing spot found near source water at [146,42,192]. | Could not find a dry reachable spot to collect water. |  | [RUN_CHAIN] remaining=failure"
              ]
            }
          ],
          "lastDecodedReason": "missing_water_bucket",
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:goal-construct-nether-portal-v1",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:craft_water_bucket:task_water_bucket_v1",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:acquire_flint_and_steel:task_flint_and_steel_v1",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:collect_dirt_scaffold",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:build_nether_portal_from_lava_pool:goal_build_nether_portal_from_lava_pool"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 5,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:craft_water_bucket:task_water_bucket_v1",
          "type": "instruction",
          "category": "instruction",
          "label": "craft a water bucket",
          "originalLabel": "craft a water bucket",
          "name": "craft a water bucket",
          "detail": "the craft a water bucket instruction chain P-signal is satisfied, or that chain completes successfully.",
          "rawCommand": "!runChain(\"craft a water bucket\")",
          "instructionName": "craft a water bucket",
          "activationCount": 1,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ],
          "depths": [
            1
          ],
          "executable": true,
          "executableCommands": [
            "!runChain(\"craft a water bucket\")"
          ],
          "skills": [
            {
              "command": "runChain",
              "args": [
                "craft a water bucket"
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "the craft a water bucket instruction chain P-signal is satisfied, or that chain completes successfully.",
          "failureCondition": "the craft a water bucket instruction chain fails or still requires action after its own P-signal verification.",
          "blueEdgeTarget": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:acquire_flint_and_steel:task_flint_and_steel_v1",
          "redEdgeTarget": "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
          "subchainReference": true,
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1",
          "canonicalInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1",
          "visualFamilyKey": "instruction-reference:goal-construct-nether-portal-v1:craft_water_bucket",
          "subchainCalls": [
            {
              "subchain": true,
              "edgeKind": "subchain",
              "label": "runChain",
              "command": "!runChain(\"craft a water bucket\")",
              "callsChain": "craft a water bucket",
              "targetChainName": "craft a water bucket",
              "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1",
              "visualTarget": "agent:andy:instruction:task-water-bucket-v1"
            }
          ],
          "hardFields": [
            "successCondition",
            "failureCondition"
          ],
          "softFields": [
            "instructionName",
            "subchainCalls"
          ],
          "semanticConnections": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:goal-construct-nether-portal-v1"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:acquire_flint_and_steel:task_flint_and_steel_v1",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
            "agent:andy:instruction:task-water-bucket-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "visualPosition": {
            "x": 382.9004800460176,
            "y": 1553.0107144682142
          },
          "editorEdited": true,
          "expandsTo": [],
          "depth": 1,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:acquire_flint_and_steel:task_flint_and_steel_v1",
          "type": "instruction",
          "category": "instruction",
          "label": "acquire flint and steel",
          "originalLabel": "acquire flint and steel",
          "name": "acquire flint and steel",
          "detail": "inventory contains flint_and_steel; if missing, the acquire flint and steel chain succeeds and inventory is re-verified.",
          "rawCommand": "!runChain(\"acquire flint and steel\")",
          "instructionName": "acquire flint and steel",
          "activationCount": 1,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ],
          "depths": [
            2
          ],
          "executable": true,
          "executableCommands": [
            "!runChain(\"acquire flint and steel\")"
          ],
          "skills": [
            {
              "command": "runChain",
              "args": [
                "acquire flint and steel"
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory contains flint_and_steel; if missing, the acquire flint and steel chain succeeds and inventory is re-verified.",
          "failureCondition": "flint_and_steel is still missing after the acquire flint and steel chain, or no acquisition chain can execute.",
          "blueEdgeTarget": "agent:andy:chain-node:goal-construct-nether-portal-v1:collect_dirt_scaffold",
          "redEdgeTarget": "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
          "subchainReference": true,
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1",
          "canonicalInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1",
          "visualFamilyKey": "instruction-reference:goal-construct-nether-portal-v1:acquire_flint_and_steel",
          "subchainCalls": [
            {
              "subchain": true,
              "edgeKind": "subchain",
              "label": "runChain",
              "command": "!runChain(\"acquire flint and steel\")",
              "callsChain": "acquire flint and steel",
              "targetChainName": "acquire flint and steel",
              "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1",
              "visualTarget": "agent:andy:instruction:task-flint-and-steel-v1"
            }
          ],
          "hardFields": [
            "successCondition",
            "failureCondition"
          ],
          "softFields": [
            "instructionName",
            "subchainCalls"
          ],
          "semanticConnections": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:craft_water_bucket:task_water_bucket_v1"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-construct-nether-portal-v1:collect_dirt_scaffold",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
            "agent:andy:instruction:task-flint-and-steel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "visualPosition": {
            "x": 586.1315830759725,
            "y": 1550.3207050442327
          },
          "editorEdited": true,
          "expandsTo": [],
          "depth": 2,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-construct-nether-portal-v1:collect_dirt_scaffold",
          "type": "collect",
          "category": "collect",
          "label": "collect dirt x20",
          "originalLabel": "collect dirt x20",
          "name": "collect dirt x20",
          "detail": "inventory dirt >= 20 for portal replay scaffold/support blocks.",
          "rawCommand": "!collectBlocks(\"dirt\", 20)",
          "activationCount": 1,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ],
          "depths": [
            3
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!collectBlocks(\"dirt\", 20)"
          ],
          "skills": [
            {
              "command": "collectBlocks",
              "args": [
                "dirt",
                20
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory dirt >= 20 for portal replay scaffold/support blocks.",
          "repeatCondition": "inventory progress increased but target is not reached",
          "repairCondition": "searchForBlock(\"dirt\") again, reposition, then retry collect x1",
          "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "failureCondition": "dirt scaffold collection fails before inventory dirt reaches 20.",
          "failureRepairStrategy": "searchForBlock(\"dirt\") again, reposition, then retry collect x1",
          "blueEdgeTarget": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:build_nether_portal_from_lava_pool:goal_build_nether_portal_from_lava_pool",
          "redEdgeTarget": "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
          "storedOutputs": [
            "dirt"
          ],
          "outputItem": "dirt",
          "requiredQuantity": 20,
          "targetItem": "dirt",
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            3
          ],
          "macro": {
            "type": "collect",
            "item": "dirt",
            "blockToBreak": "dirt",
            "block_to_break": "dirt",
            "verifyItem": "dirt",
            "verify_item": "dirt",
            "inventoryItemToVerify": "dirt",
            "targetCount": 20,
            "target_count": 20,
            "successMode": "total",
            "pureActionCommand": "!collectBlocks(\"dirt\", 1)",
            "pure_command": "!collectBlocks(\"dirt\", 1)",
            "numericalLabel": "20",
            "verifierLabel": "inventory dirt increased",
            "successCondition": "inventory dirt count is at least 20",
            "repeatCondition": "inventory progress increased but target is not reached",
            "repairCondition": "searchForBlock(\"dirt\") again, reposition, then retry collect x1",
            "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
            "normalizedVisualLabel": "collect dirt",
            "visualFamilyKey": "collect:dirt",
            "displayQuantity": "x20",
            "currentCounter": null
          },
          "normalizedVisualLabel": "collect dirt",
          "visualFamilyKey": "collect:dirt",
          "displayQuantity": "x20",
          "itemName": "dirt",
          "blockToBreak": "dirt",
          "verifyItem": "dirt",
          "targetCount": 20,
          "currentCounter": null,
          "pureActionCommand": "!collectBlocks(\"dirt\", 1)",
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:acquire_flint_and_steel:task_flint_and_steel_v1"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:build_nether_portal_from_lava_pool:goal_build_nether_portal_from_lava_pool",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "visualPosition": {
            "x": 796.815763058572,
            "y": 1563.2282951161071
          },
          "editorEdited": true,
          "expandsTo": [],
          "depth": 3,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:build_nether_portal_from_lava_pool:goal_build_nether_portal_from_lava_pool",
          "type": "instruction",
          "category": "instruction",
          "label": "build nether portal from lava pool",
          "originalLabel": "build nether portal from lava pool",
          "name": "build nether portal from lava pool",
          "detail": "existing lava-pool Nether portal chain succeeds, including nether_portal verification near the final frame.",
          "rawCommand": "!runChain(\"GOAL build_nether_portal_from_lava_pool\")",
          "instructionName": "build nether portal from lava pool",
          "activationCount": 1,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ],
          "depths": [
            4
          ],
          "executable": true,
          "executableCommands": [
            "!runChain(\"GOAL build_nether_portal_from_lava_pool\")"
          ],
          "skills": [
            {
              "command": "runChain",
              "args": [
                "GOAL build_nether_portal_from_lava_pool"
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "existing lava-pool Nether portal chain succeeds, including nether_portal verification near the final frame.",
          "failureCondition": "the lava-pool Nether portal chain fails or the portal verifier does not confirm a nether_portal block.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
          "subchainReference": true,
          "callsChain": "GOAL build_nether_portal_from_lava_pool",
          "targetChainName": "GOAL build_nether_portal_from_lava_pool",
          "targetInstructionNodeId": "agent:andy:instruction:goal-build-nether-portal-from-lava-pool",
          "canonicalInstructionNodeId": "agent:andy:instruction:goal-build-nether-portal-from-lava-pool",
          "visualFamilyKey": "instruction-reference:goal-construct-nether-portal-v1:build_nether_portal_from_lava_pool",
          "subchainCalls": [
            {
              "subchain": true,
              "edgeKind": "subchain",
              "label": "runChain",
              "command": "!runChain(\"GOAL build_nether_portal_from_lava_pool\")",
              "callsChain": "GOAL build_nether_portal_from_lava_pool",
              "targetChainName": "GOAL build_nether_portal_from_lava_pool",
              "targetInstructionNodeId": "agent:andy:instruction:goal-build-nether-portal-from-lava-pool",
              "visualTarget": "agent:andy:instruction:goal-build-nether-portal-from-lava-pool"
            }
          ],
          "hardFields": [
            "successCondition",
            "failureCondition"
          ],
          "softFields": [
            "instructionName",
            "subchainCalls"
          ],
          "semanticConnections": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:chain-node:goal-construct-nether-portal-v1:collect_dirt_scaffold"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
            "agent:andy:instruction:goal-build-nether-portal-from-lava-pool"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "visualPosition": {
            "x": 1179.8003148059354,
            "y": 1526.4757940580898
          },
          "editorEdited": true,
          "expandsTo": [],
          "depth": 4,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "instruction",
          "label": "craft a stone shovel",
          "originalLabel": "craft a stone shovel",
          "name": "craft a stone shovel",
          "detail": "craft a stone shovel",
          "instructionName": "craft a stone shovel",
          "goalName": "craft a stone shovel",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:chain-node:task-stone-shovel-v1:search_acacia_log"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:chain-node:task-stone-shovel-v1:search_acacia_log",
          "redEdgeTarget": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "visualFamilyKey": "instruction:task-stone-shovel-v1",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-flint-and-steel-v1:instruction-ref:craft_stone_shovel:task_stone_shovel_v1",
            "agent:andy:chain-node:seed-wooden-sword-v1:failure",
            "agent:andy:chain-node:task-1775236557331:failure",
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:chain-node:task-water-bucket-v1:failure",
            "agent:andy:chain-node:task-flint-and-steel-v1:failure",
            "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
            "agent:andy:chain-node:task-crafting-table-v1:failure",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
            "agent:andy:chain-node:latest-session-4780f929b0fe:failure",
            "agent:andy:chain-node:latest-session-f529d174aee2:failure",
            "agent:andy:chain-node:latest-session-71e1d30d9a3e:failure",
            "agent:andy:chain-node:latest-session-b8e712707bfa:failure",
            "agent:andy:chain-node:latest-session-454de0aaf9d8:failure",
            "agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure",
            "agent:andy:chain-node:latest-session-40823d7852fe:failure",
            "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
            "agent:andy:chain-node:latest-session-13743c67fe56:failure",
            "agent:andy:chain-node:latest-session-f3ccdbb37c10:failure"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-stone-shovel-v1:failure",
            "agent:andy:chain-node:task-stone-shovel-v1:search_acacia_log"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "visualPosition": {
            "x": 161.8717255876678,
            "y": 1316.8241984369743
          },
          "editorEdited": true,
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ],
          "depths": [
            10
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [],
          "lastDecodedReason": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:task-stone-shovel-v1",
            "agent:andy:chain-node:task-stone-shovel-v1:search_acacia_log",
            "agent:andy:chain-node:task-stone-shovel-v1:collect_acacia_log",
            "agent:andy:chain-node:task-stone-shovel-v1:craft_acacia_planks",
            "agent:andy:chain-node:task-stone-shovel-v1:craft_crafting_table",
            "agent:andy:chain-node:task-stone-shovel-v1:craft_stick",
            "agent:andy:chain-node:task-stone-shovel-v1:craft_wooden_pickaxe",
            "agent:andy:chain-node:task-stone-shovel-v1:search_stone",
            "agent:andy:chain-node:task-stone-shovel-v1:collect_stone_for_tools",
            "agent:andy:chain-node:task-stone-shovel-v1:craft_stone_shovel"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 10,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:search_acacia_log",
          "type": "search",
          "category": "search",
          "label": "search acacia log",
          "originalLabel": "search acacia log",
          "name": "search acacia log",
          "detail": "A usable acacia_log source block is found.",
          "rawCommand": "!searchForBlock(\"acacia_log\", 511)",
          "activationCount": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ],
          "depths": [
            1
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!searchForBlock(\"acacia_log\", 511)"
          ],
          "skills": [
            {
              "command": "searchForBlock",
              "args": [
                "acacia_log",
                511
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "A usable acacia_log source block is found.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "No reachable acacia_log source is found.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:task-stone-shovel-v1:collect_acacia_log",
          "redEdgeTarget": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            1
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "search:search_acacia_log",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-stone-shovel-v1:collect_acacia_log",
            "agent:andy:chain-node:task-stone-shovel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 1,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:collect_acacia_log",
          "type": "collect",
          "category": "collect",
          "label": "collect acacia log x3",
          "originalLabel": "collect acacia log x3",
          "name": "collect acacia log x3",
          "detail": "inventory acacia_log gained >= 3",
          "rawCommand": "!collectBlocks(\"acacia_log\", 3)",
          "activationCount": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ],
          "depths": [
            2
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!collectBlocks(\"acacia_log\", 3)"
          ],
          "skills": [
            {
              "command": "collectBlocks",
              "args": [
                "acacia_log",
                3
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory acacia_log gained >= 3",
          "repeatCondition": "inventory progress increased but target is not reached",
          "repairCondition": "searchForBlock(\"acacia_log\") again, reposition, then retry collect x1",
          "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "failureCondition": "collect macro cannot verify required inventory gain after attempts/repairs.",
          "failureRepairStrategy": "searchForBlock(\"acacia_log\") again, reposition, then retry collect x1",
          "blueEdgeTarget": "agent:andy:chain-node:task-stone-shovel-v1:craft_acacia_planks",
          "redEdgeTarget": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": 3,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            2
          ],
          "macro": {
            "type": "collect",
            "item": "acacia_log",
            "blockToBreak": "acacia_log",
            "block_to_break": "acacia_log",
            "verifyItem": "acacia_log",
            "verify_item": "acacia_log",
            "inventoryItemToVerify": "acacia_log",
            "targetCount": 3,
            "target_count": 3,
            "successMode": "gain",
            "pureActionCommand": "!collectBlocks(\"acacia_log\", 1)",
            "pure_command": "!collectBlocks(\"acacia_log\", 1)",
            "numericalLabel": "3",
            "verifierLabel": "inventory acacia_log increased",
            "successCondition": "inventory acacia_log gained >= 3",
            "repeatCondition": "inventory progress increased but target is not reached",
            "repairCondition": "searchForBlock(\"acacia_log\") again, reposition, then retry collect x1",
            "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
            "normalizedVisualLabel": "collect acacia log",
            "visualFamilyKey": "collect:acacia_log",
            "displayQuantity": "x3",
            "currentCounter": null
          },
          "normalizedVisualLabel": "collect acacia log",
          "visualFamilyKey": "collect:acacia_log",
          "displayQuantity": "x3",
          "itemName": "acacia_log",
          "blockToBreak": "acacia_log",
          "verifyItem": "acacia_log",
          "targetCount": 3,
          "currentCounter": null,
          "pureActionCommand": "!collectBlocks(\"acacia_log\", 1)",
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-stone-shovel-v1:search_acacia_log"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-stone-shovel-v1:craft_acacia_planks",
            "agent:andy:chain-node:task-stone-shovel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 2,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:craft_acacia_planks",
          "type": "craft",
          "category": "craft",
          "label": "craft acacia planks x3",
          "originalLabel": "craft acacia planks x3",
          "name": "craft acacia planks x3",
          "detail": "inventory acacia_planks increased by 3 or contains at least 3",
          "rawCommand": "!craftRecipe(\"acacia_planks\", 3)",
          "activationCount": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ],
          "depths": [
            3
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"acacia_planks\", 3)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "acacia_planks",
                3
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory acacia_planks increased by 3 or contains at least 3",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureCondition": "inventory acacia_planks target is not verified after crafting or repair attempts fail.",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "blueEdgeTarget": "agent:andy:chain-node:task-stone-shovel-v1:craft_crafting_table",
          "redEdgeTarget": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "storedOutputs": [
            "acacia_planks"
          ],
          "outputItem": "acacia_planks",
          "requiredQuantity": 3,
          "targetItem": "acacia_planks",
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            3
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:craft_acacia_planks_x3",
          "displayQuantity": null,
          "itemName": "acacia_planks",
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-stone-shovel-v1:collect_acacia_log"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-stone-shovel-v1:craft_crafting_table",
            "agent:andy:chain-node:task-stone-shovel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 3,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:craft_crafting_table",
          "type": "craft",
          "category": "craft",
          "label": "craft crafting table x1",
          "originalLabel": "craft crafting table x1",
          "name": "craft crafting table x1",
          "detail": "inventory crafting_table increased by 1 or contains at least 1",
          "rawCommand": "!craftRecipe(\"crafting_table\", 1)",
          "activationCount": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ],
          "depths": [
            4
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"crafting_table\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "crafting_table",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory crafting_table increased by 1 or contains at least 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureCondition": "inventory crafting_table target is not verified after crafting or repair attempts fail.",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "blueEdgeTarget": "agent:andy:chain-node:task-stone-shovel-v1:craft_stick",
          "redEdgeTarget": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "storedOutputs": [
            "crafting_table"
          ],
          "outputItem": "crafting_table",
          "requiredQuantity": 1,
          "targetItem": "crafting_table",
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            4
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:craft_crafting_table_x1",
          "displayQuantity": null,
          "itemName": "crafting_table",
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-stone-shovel-v1:craft_acacia_planks"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-stone-shovel-v1:craft_stick",
            "agent:andy:chain-node:task-stone-shovel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 4,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:craft_stick",
          "type": "craft",
          "category": "craft",
          "label": "craft stick x1",
          "originalLabel": "craft stick x1",
          "name": "craft stick x1",
          "detail": "inventory stick increased by 1 or contains at least 1",
          "rawCommand": "!craftRecipe(\"stick\", 1)",
          "activationCount": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ],
          "depths": [
            5
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"stick\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "stick",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory stick increased by 1 or contains at least 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureCondition": "inventory stick target is not verified after crafting or repair attempts fail.",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "blueEdgeTarget": "agent:andy:chain-node:task-stone-shovel-v1:craft_wooden_pickaxe",
          "redEdgeTarget": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "storedOutputs": [
            "stick"
          ],
          "outputItem": "stick",
          "requiredQuantity": 1,
          "targetItem": "stick",
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            5
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:craft_stick_x1",
          "displayQuantity": null,
          "itemName": "stick",
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-stone-shovel-v1:craft_crafting_table"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-stone-shovel-v1:craft_wooden_pickaxe",
            "agent:andy:chain-node:task-stone-shovel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 5,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:craft_wooden_pickaxe",
          "type": "craft",
          "category": "craft",
          "label": "craft wooden pickaxe x1",
          "originalLabel": "craft wooden pickaxe x1",
          "name": "craft wooden pickaxe x1",
          "detail": "inventory wooden_pickaxe increased by 1 or contains at least 1",
          "rawCommand": "!craftRecipe(\"wooden_pickaxe\", 1)",
          "activationCount": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ],
          "depths": [
            6
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"wooden_pickaxe\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "wooden_pickaxe",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory wooden_pickaxe increased by 1 or contains at least 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureCondition": "inventory wooden_pickaxe target is not verified after crafting or repair attempts fail.",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "blueEdgeTarget": "agent:andy:chain-node:task-stone-shovel-v1:search_stone",
          "redEdgeTarget": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "storedOutputs": [
            "wooden_pickaxe"
          ],
          "outputItem": "wooden_pickaxe",
          "requiredQuantity": 1,
          "targetItem": "wooden_pickaxe",
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            6
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:craft_wooden_pickaxe_x1",
          "displayQuantity": null,
          "itemName": "wooden_pickaxe",
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-stone-shovel-v1:craft_stick"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-stone-shovel-v1:search_stone",
            "agent:andy:chain-node:task-stone-shovel-v1:failure",
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 6,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:search_stone",
          "type": "search",
          "category": "search",
          "label": "search stone",
          "originalLabel": "search stone",
          "name": "search stone",
          "detail": "A usable stone source block is found.",
          "rawCommand": "!searchForBlock(\"stone\", 511)",
          "activationCount": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ],
          "depths": [
            7
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!searchForBlock(\"stone\", 511)"
          ],
          "skills": [
            {
              "command": "searchForBlock",
              "args": [
                "stone",
                511
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "A usable stone source block is found.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "No reachable stone source is found.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:task-stone-shovel-v1:collect_stone_for_tools",
          "redEdgeTarget": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            7
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "search:search_stone",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-stone-shovel-v1:craft_wooden_pickaxe"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-stone-shovel-v1:collect_stone_for_tools",
            "agent:andy:chain-node:task-stone-shovel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 7,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:collect_stone_for_tools",
          "type": "collect",
          "category": "collect",
          "label": "collect stone x1",
          "originalLabel": "collect stone x1",
          "name": "collect stone x1",
          "detail": "inventory cobblestone gained >= 1",
          "rawCommand": "!collectBlocks(\"stone\", 1)",
          "activationCount": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ],
          "depths": [
            8
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!collectBlocks(\"stone\", 1)"
          ],
          "skills": [
            {
              "command": "collectBlocks",
              "args": [
                "stone",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory cobblestone gained >= 1",
          "repeatCondition": "inventory progress increased but target is not reached",
          "repairCondition": "searchForBlock(\"stone\") again, reposition, then retry collect x1",
          "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "failureCondition": "collect macro cannot verify required inventory gain after attempts/repairs.",
          "failureRepairStrategy": "searchForBlock(\"stone\") again, reposition, then retry collect x1",
          "blueEdgeTarget": "agent:andy:chain-node:task-stone-shovel-v1:craft_stone_shovel",
          "redEdgeTarget": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": 1,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            8
          ],
          "macro": {
            "type": "collect",
            "item": "stone",
            "blockToBreak": "stone",
            "block_to_break": "stone",
            "verifyItem": "cobblestone",
            "verify_item": "cobblestone",
            "inventoryItemToVerify": "cobblestone",
            "targetCount": 1,
            "target_count": 1,
            "successMode": "gain",
            "pureActionCommand": "!collectBlocks(\"stone\", 1)",
            "pure_command": "!collectBlocks(\"stone\", 1)",
            "numericalLabel": "1",
            "verifierLabel": "inventory cobblestone increased",
            "successCondition": "inventory cobblestone gained >= 1",
            "repeatCondition": "inventory progress increased but target is not reached",
            "repairCondition": "searchForBlock(\"stone\") again, reposition, then retry collect x1",
            "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
            "normalizedVisualLabel": "collect stone",
            "visualFamilyKey": "collect:stone",
            "displayQuantity": "x1",
            "currentCounter": null
          },
          "normalizedVisualLabel": "collect stone",
          "visualFamilyKey": "collect:stone",
          "displayQuantity": "x1",
          "itemName": "cobblestone",
          "blockToBreak": "stone",
          "verifyItem": "cobblestone",
          "targetCount": 1,
          "currentCounter": null,
          "pureActionCommand": "!collectBlocks(\"stone\", 1)",
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-stone-shovel-v1:search_stone"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-stone-shovel-v1:craft_stone_shovel",
            "agent:andy:chain-node:task-stone-shovel-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 8,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:craft_stone_shovel",
          "type": "craft",
          "category": "craft",
          "label": "craft stone shovel x1",
          "originalLabel": "craft stone shovel x1",
          "name": "craft stone shovel x1",
          "detail": "inventory stone_shovel increased by 1 or contains at least 1",
          "rawCommand": "!craftRecipe(\"stone_shovel\", 1)",
          "activationCount": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ],
          "depths": [
            9
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"stone_shovel\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "stone_shovel",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory stone_shovel increased by 1 or contains at least 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureCondition": "inventory stone_shovel target is not verified after crafting or repair attempts fail.",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "storedOutputs": [
            "stone_shovel"
          ],
          "outputItem": "stone_shovel",
          "requiredQuantity": 1,
          "targetItem": "stone_shovel",
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            9
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:craft_stone_shovel_x1",
          "displayQuantity": null,
          "itemName": "stone_shovel",
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-stone-shovel-v1:collect_stone_for_tools"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-stone-shovel-v1:failure",
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 9,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:task-crafting-table-v1",
          "type": "instruction",
          "label": "craft crafting table",
          "originalLabel": "craft crafting table",
          "name": "craft crafting table",
          "detail": "craft crafting table",
          "instructionName": "craft crafting table",
          "goalName": "craft crafting table",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "task-crafting-table-v1"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:chain-node:task-crafting-table-v1:collect_oak_log"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:chain-node:task-crafting-table-v1:collect_oak_log",
          "redEdgeTarget": "agent:andy:chain-node:task-crafting-table-v1:failure",
          "visualFamilyKey": "instruction:task-crafting-table-v1",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:task-crafting-table-v1:failure",
            "agent:andy:chain-node:task-crafting-table-v1:collect_oak_log"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-crafting-table-v1:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "task-crafting-table-v1"
          ],
          "depths": [
            4
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [],
          "lastDecodedReason": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:task-crafting-table-v1",
            "agent:andy:chain-node:task-crafting-table-v1:collect_oak_log",
            "agent:andy:chain-node:task-crafting-table-v1:craft_oak_planks",
            "agent:andy:chain-node:task-crafting-table-v1:craft_crafting_table"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 4,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-crafting-table-v1:collect_oak_log",
          "type": "collect",
          "category": "collect",
          "label": "collect oak log x1",
          "originalLabel": "collect oak log x1",
          "name": "collect oak log x1",
          "detail": "inventory oak_log gained >= 1 or inventory has a usable log",
          "rawCommand": "!collectBlocks(\"oak_log\", 1)",
          "activationCount": 1,
          "chainIds": [
            "task-crafting-table-v1"
          ],
          "depths": [
            1
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!collectBlocks(\"oak_log\", 1)"
          ],
          "skills": [
            {
              "command": "collectBlocks",
              "args": [
                "oak_log",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory oak_log gained >= 1 or inventory has a usable log",
          "repeatCondition": "inventory progress increased but target is not reached",
          "repairCondition": "searchForBlock(\"oak_log\") again, reposition, then retry collect x1",
          "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "failureCondition": "oak_log collection cannot verify a usable log after attempts/repairs.",
          "failureRepairStrategy": "searchForBlock(\"oak_log\") again, reposition, then retry collect x1",
          "blueEdgeTarget": "agent:andy:chain-node:task-crafting-table-v1:craft_oak_planks",
          "redEdgeTarget": "agent:andy:chain-node:task-crafting-table-v1:failure",
          "storedOutputs": [
            "oak_log"
          ],
          "outputItem": "oak_log",
          "requiredQuantity": 1,
          "targetItem": "log",
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            1
          ],
          "macro": {
            "type": "collect",
            "item": "oak_log",
            "blockToBreak": "oak_log",
            "block_to_break": "oak_log",
            "verifyItem": "oak_log",
            "verify_item": "oak_log",
            "inventoryItemToVerify": "oak_log",
            "targetCount": 1,
            "target_count": 1,
            "successMode": "gain",
            "pureActionCommand": "!collectBlocks(\"oak_log\", 1)",
            "pure_command": "!collectBlocks(\"oak_log\", 1)",
            "numericalLabel": "1",
            "verifierLabel": "inventory oak_log increased",
            "successCondition": "inventory oak_log gained >= 1",
            "repeatCondition": "inventory progress increased but target is not reached",
            "repairCondition": "searchForBlock(\"oak_log\") again, reposition, then retry collect x1",
            "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
            "normalizedVisualLabel": "collect oak log",
            "visualFamilyKey": "collect:oak_log",
            "displayQuantity": "x1",
            "currentCounter": null
          },
          "normalizedVisualLabel": "collect oak log",
          "visualFamilyKey": "collect:oak_log",
          "displayQuantity": "x1",
          "itemName": "oak_log",
          "blockToBreak": "oak_log",
          "verifyItem": "oak_log",
          "targetCount": 1,
          "currentCounter": null,
          "pureActionCommand": "!collectBlocks(\"oak_log\", 1)",
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:instruction:task-crafting-table-v1"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-crafting-table-v1:craft_oak_planks",
            "agent:andy:chain-node:task-crafting-table-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 1,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-crafting-table-v1:craft_oak_planks",
          "type": "craft",
          "category": "craft",
          "label": "craft oak planks x4",
          "originalLabel": "craft oak planks x4",
          "name": "craft oak planks x4",
          "detail": "inventory oak_planks >= 4 or inventory increased by 4; any compatible planks satisfy the generic plank requirement.",
          "rawCommand": "!craftRecipe(\"oak_planks\", 4)",
          "activationCount": 1,
          "chainIds": [
            "task-crafting-table-v1"
          ],
          "depths": [
            2
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"oak_planks\", 4)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "oak_planks",
                4
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory oak_planks >= 4 or inventory increased by 4; any compatible planks satisfy the generic plank requirement.",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureCondition": "oak_planks target is not verified after crafting or repair attempts fail.",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "blueEdgeTarget": "agent:andy:chain-node:task-crafting-table-v1:craft_crafting_table",
          "redEdgeTarget": "agent:andy:chain-node:task-crafting-table-v1:failure",
          "storedOutputs": [
            "oak_planks"
          ],
          "outputItem": "oak_planks",
          "requiredQuantity": 4,
          "targetItem": "planks",
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            2
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:craft_oak_planks_x4",
          "displayQuantity": null,
          "itemName": "oak_planks",
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": 4,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-crafting-table-v1:collect_oak_log"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-crafting-table-v1:craft_crafting_table",
            "agent:andy:chain-node:task-crafting-table-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 2,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:task-crafting-table-v1:craft_crafting_table",
          "type": "craft",
          "category": "craft",
          "label": "craft crafting table x1",
          "originalLabel": "craft crafting table x1",
          "name": "craft crafting table x1",
          "detail": "inventory crafting_table >= 1",
          "rawCommand": "!craftRecipe(\"crafting_table\", 1)",
          "activationCount": 1,
          "chainIds": [
            "task-crafting-table-v1"
          ],
          "depths": [
            3
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!craftRecipe(\"crafting_table\", 1)"
          ],
          "skills": [
            {
              "command": "craftRecipe",
              "args": [
                "crafting_table",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "inventory crafting_table >= 1",
          "repeatCondition": "retry only after a repair action changes available ingredients or crafting context",
          "repairCondition": "repair missing craft ingredients when a subgoal is available",
          "failCondition": "inventory target is not verified after allowed attempts or no repair path exists",
          "failureCondition": "crafting_table target is not verified after crafting or repair attempts fail.",
          "failureRepairStrategy": "repair missing craft ingredients when a subgoal is available",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:task-crafting-table-v1:failure",
          "storedOutputs": [
            "crafting_table"
          ],
          "outputItem": "crafting_table",
          "requiredQuantity": 1,
          "targetItem": "crafting_table",
          "maxAttempts": null,
          "signalModeSupported": [
            "P",
            "S"
          ],
          "sourceActionIndices": [
            3
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "craft:craft_crafting_table_x1",
          "displayQuantity": null,
          "itemName": "crafting_table",
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": 1,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:task-crafting-table-v1:craft_oak_planks"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:task-crafting-table-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 3,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:stm-retrieve-crafting-table-location-v1",
          "type": "instruction",
          "label": "retrieve crafting table location",
          "originalLabel": "retrieve crafting table location",
          "name": "retrieve crafting table location",
          "detail": "retrieve crafting table location",
          "instructionName": "retrieve crafting table location",
          "goalName": "retrieve crafting table location",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 2,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "depths": [
            0,
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location",
          "redEdgeTarget": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
          "visualFamilyKey": "instruction:stm-retrieve-crafting-table-location-v1",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "category": "instruction",
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "depths": [
            9
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [
            {
              "timestamp": "2026-06-01T17:54:02.789Z",
              "chain_id": "stm-retrieve-crafting-table-location-v1",
              "chain_name": "retrieve crafting table location",
              "failed_node": "remember location",
              "failed_command": null,
              "raw_reason": "no .txt short-term-memory session file found in bots/andy/short-term-memory",
              "reason_type": "unknown_failure",
              "source_node_id": "chain:stm-retrieve-crafting-table-location-v1:node:remember_location",
              "inventory_snapshot": {
                "cobblestone": 129,
                "bucket": 1,
                "white_bed": 1,
                "wooden_pickaxe": 1,
                "oak_planks": 3,
                "dirt": 15,
                "crafting_table": 1,
                "raw_iron": 1
              },
              "bot_position": {
                "x": 136,
                "y": 37,
                "z": 257
              },
              "recent_outputs": [
                "no .txt short-term-memory session file found in bots/andy/short-term-memory"
              ]
            },
            {
              "timestamp": "2026-05-31T23:29:20.792Z",
              "chain_id": "stm-retrieve-crafting-table-location-v1",
              "chain_name": "retrieve crafting table location",
              "failed_node": "remember location",
              "failed_command": null,
              "raw_reason": "no .txt short-term-memory session file found in bots/andy/short-term-memory",
              "reason_type": "unknown_failure",
              "source_node_id": "chain:stm-retrieve-crafting-table-location-v1:node:remember_location",
              "inventory_snapshot": {
                "oak_planks": 5,
                "bucket": 1,
                "stone_pickaxe": 1,
                "cobblestone": 11,
                "wooden_pickaxe": 1,
                "dirt": 8,
                "crafting_table": 1
              },
              "bot_position": {
                "x": 146,
                "y": 44,
                "z": 195
              },
              "recent_outputs": [
                "no .txt short-term-memory session file found in bots/andy/short-term-memory"
              ]
            },
            {
              "timestamp": "2026-05-31T23:24:59.495Z",
              "chain_id": "stm-retrieve-crafting-table-location-v1",
              "chain_name": "retrieve crafting table location",
              "failed_node": "remember location",
              "failed_command": null,
              "raw_reason": "no .txt short-term-memory session file found in bots/andy/short-term-memory",
              "reason_type": "unknown_failure",
              "source_node_id": "chain:stm-retrieve-crafting-table-location-v1:node:remember_location",
              "inventory_snapshot": {
                "oak_log": 2,
                "oak_planks": 10,
                "crafting_table": 1,
                "stick": 4
              },
              "bot_position": {
                "x": 152,
                "y": 77,
                "z": 203
              },
              "recent_outputs": [
                "no .txt short-term-memory session file found in bots/andy/short-term-memory"
              ]
            }
          ],
          "lastDecodedReason": "unknown_failure",
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:stm-retrieve-crafting-table-location-v1",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:go_to_that_location",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:actual_short_term_memory",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:short_term_memory_usage",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:short_term_memory_efficiency_improver"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 9,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location",
          "type": "short-term-memory-usage-function",
          "category": "short-term-memory-usage",
          "label": "remember location",
          "originalLabel": "remember location",
          "name": "remember location",
          "detail": "Find the newest placed crafting_table coordinate that has not later been broken.",
          "rawCommand": "short_term_memory_usage.find_placed_block_location(\"crafting_table\")",
          "activationCount": 2,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "depths": [
            1,
            1
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "short_term_memory_usage.find_placed_block_location(\"crafting_table\")"
          ],
          "skills": [
            {
              "command": "short_term_memory_usage.find_placed_block_location(\"crafting_table\")",
              "args": []
            },
            {
              "command": "short_term_memory_usage.find_placed_block_location(\"crafting_table\")",
              "args": [
                "crafting_table"
              ]
            }
          ],
          "requiredItems": [],
          "successCondition": "Find the newest placed crafting_table coordinate that has not later been broken.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "GraphML runtime node failed or did not satisfy its success condition.",
          "blueEdgeTarget": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:go_to_that_location",
          "redEdgeTarget": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
          "storedOutputs": [
            "stm.crafting_table_coord"
          ],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            1
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "short-term-memory-usage:remember_location",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "skills",
            "successCondition"
          ],
          "softFields": [
            "failureCondition",
            "storedOutputs"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:instruction:stm-retrieve-crafting-table-location-v1",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:actual_short_term_memory",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:short_term_memory_usage",
            "agent:andy:system:actual-short-term-memory-v1",
            "agent:andy:system:short-term-memory-usage-v1"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:go_to_that_location",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 1,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:go_to_that_location",
          "type": "movement",
          "category": "movement",
          "label": "go to that location",
          "originalLabel": "go to that location",
          "name": "go to that location",
          "detail": "Path to the crafting table coordinate returned by short-term memory usage.",
          "rawCommand": "!goToCoordinates($stm.crafting_table_coord.x, $stm.crafting_table_coord.y, $stm.crafting_table_coord.z, 1)",
          "activationCount": 2,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "depths": [
            2,
            2
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!goToCoordinates($stm.crafting_table_coord.x, $stm.crafting_table_coord.y, $stm.crafting_table_coord.z, 1)"
          ],
          "skills": [
            {
              "command": "goToCoordinates",
              "args": [
                1
              ],
              "source": "BOT_COMMANDS.md"
            },
            {
              "command": "goToCoordinates",
              "args": [
                "$stm.crafting_table_coord"
              ]
            }
          ],
          "requiredItems": [],
          "successCondition": "Path to the crafting table coordinate returned by short-term memory usage.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            2
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "movement:go_to_that_location",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 2,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:actual_short_term_memory",
          "type": "system",
          "category": "actual-short-term-memory",
          "label": "actual short term memory",
          "originalLabel": "actual short term memory",
          "name": "actual short term memory",
          "detail": "Session-scoped ACTION lines under bots/andy/short-term-memory/*.txt.",
          "rawCommand": "",
          "activationCount": 2,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "depths": [
            3,
            6
          ],
          "feedback": "",
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "requiredItems": [],
          "successCondition": "Session-scoped ACTION lines under bots/andy/short-term-memory/*.txt.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "GraphML runtime node failed or did not satisfy its success condition.",
          "blueEdgeTarget": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location",
          "redEdgeTarget": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            3,
            6
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "actual-short-term-memory:actual_short_term_memory",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "failureCondition",
            "storedOutputs"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 4.5,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:short_term_memory_usage",
          "type": "system",
          "category": "short-term-memory-usage",
          "label": "short term memory usage",
          "originalLabel": "short term memory usage",
          "name": "short term memory usage",
          "detail": "Runtime functions that read actual short-term memory and return useful coordinates to failure repair chains.",
          "rawCommand": "",
          "activationCount": 2,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "depths": [
            4,
            7
          ],
          "feedback": "",
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "requiredItems": [],
          "successCondition": "Runtime functions that read actual short-term memory and return useful coordinates to failure repair chains.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "GraphML runtime node failed or did not satisfy its success condition.",
          "blueEdgeTarget": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location",
          "redEdgeTarget": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
          "storedOutputs": [
            "stm.crafting_table_coord"
          ],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            4,
            7
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "short-term-memory-usage:short_term_memory_usage",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "failureCondition",
            "storedOutputs"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 5.5,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:short_term_memory_efficiency_improver",
          "type": "system",
          "category": "short-term-memory-efficiency-improver",
          "label": "short term memory efficiency improver",
          "originalLabel": "short term memory efficiency improver",
          "name": "short term memory efficiency improver",
          "detail": "Reserved for future logic that removes unnecessary session memory or improves lookup algorithms.",
          "rawCommand": "",
          "activationCount": 2,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "depths": [
            5,
            8
          ],
          "feedback": "",
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "requiredItems": [],
          "successCondition": "Reserved for future logic that removes unnecessary session memory or improves lookup algorithms.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "GraphML runtime node failed or did not satisfy its success condition.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            5,
            8
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "short-term-memory-efficiency-improver:short_term_memory_efficiency_improver",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "failureCondition",
            "storedOutputs"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 6.5,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:latest-session-4780f929b0fe",
          "type": "instruction",
          "label": "latest session",
          "originalLabel": "latest session",
          "name": "latest session",
          "detail": "latest session",
          "instructionName": "latest session",
          "goalName": "latest session",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "latest-session-4780f929b0fe"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:chain-node:latest-session-4780f929b0fe:stop"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-4780f929b0fe:stop",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-4780f929b0fe:failure",
          "visualFamilyKey": "instruction:latest-session-4780f929b0fe",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-4780f929b0fe:failure",
            "agent:andy:chain-node:latest-session-4780f929b0fe:stop"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-4780f929b0fe:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "latest-session-4780f929b0fe"
          ],
          "depths": [
            2
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [],
          "lastDecodedReason": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-4780f929b0fe",
            "agent:andy:chain-node:latest-session-4780f929b0fe:stop"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 2,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-4780f929b0fe:stop",
          "type": "memory-unit",
          "category": "system",
          "label": "!stop",
          "originalLabel": "!stop",
          "name": "!stop",
          "detail": "!stop",
          "rawCommand": "!stop",
          "activationCount": 1,
          "chainIds": [
            "latest-session-4780f929b0fe"
          ],
          "depths": [
            1
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!stop"
          ],
          "skills": [
            {
              "command": "stop",
              "args": [],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "!stop",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:latest-session-4780f929b0fe:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            1
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "system:stop",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-4780f929b0fe"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-4780f929b0fe:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 1,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:latest-session-f529d174aee2",
          "type": "instruction",
          "label": "latest session",
          "originalLabel": "latest session",
          "name": "latest session",
          "detail": "latest session",
          "instructionName": "latest session",
          "goalName": "latest session",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "latest-session-f529d174aee2"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:chain-node:latest-session-f529d174aee2:go_to_remembered_place_last_death_position"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-f529d174aee2:go_to_remembered_place_last_death_position",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-f529d174aee2:failure",
          "visualFamilyKey": "instruction:latest-session-f529d174aee2",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-f529d174aee2:failure",
            "agent:andy:chain-node:latest-session-f529d174aee2:go_to_remembered_place_last_death_position"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-f529d174aee2:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "latest-session-f529d174aee2"
          ],
          "depths": [
            5
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [],
          "lastDecodedReason": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-f529d174aee2",
            "agent:andy:chain-node:latest-session-f529d174aee2:go_to_remembered_place_last_death_position",
            "agent:andy:chain-node:latest-session-f529d174aee2:stats",
            "agent:andy:chain-node:latest-session-f529d174aee2:attack_creeper",
            "agent:andy:chain-node:latest-session-f529d174aee2:gotosurface"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 5,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-f529d174aee2:go_to_remembered_place_last_death_position",
          "type": "memory-unit",
          "category": "movement",
          "label": "go to remembered place last death position",
          "originalLabel": "go to remembered place last death position",
          "name": "go to remembered place last death position",
          "detail": "!goToRememberedPlace(\"last_death_position\")",
          "rawCommand": "!goToRememberedPlace(\"last_death_position\")",
          "activationCount": 1,
          "chainIds": [
            "latest-session-f529d174aee2"
          ],
          "depths": [
            1
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!goToRememberedPlace(\"last_death_position\")"
          ],
          "skills": [
            {
              "command": "goToRememberedPlace",
              "args": [
                "last_death_position"
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "!goToRememberedPlace(\"last_death_position\")",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-f529d174aee2:stats",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-f529d174aee2:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            1
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "movement:go_to_remembered_place_last_death_position",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-f529d174aee2",
            "agent:andy:chain-node:latest-session-f529d174aee2:stats"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-f529d174aee2:stats",
            "agent:andy:chain-node:latest-session-f529d174aee2:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 1,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-f529d174aee2:stats",
          "type": "memory-unit",
          "category": "system",
          "label": "!stats",
          "originalLabel": "!stats",
          "name": "!stats",
          "detail": "!stats",
          "rawCommand": "!stats",
          "activationCount": 1,
          "chainIds": [
            "latest-session-f529d174aee2"
          ],
          "depths": [
            2
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!stats"
          ],
          "skills": [
            {
              "command": "stats",
              "args": [],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "!stats",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-f529d174aee2:go_to_remembered_place_last_death_position",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-f529d174aee2:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            2
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "system:stats",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:latest-session-f529d174aee2:go_to_remembered_place_last_death_position"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-f529d174aee2:go_to_remembered_place_last_death_position",
            "agent:andy:chain-node:latest-session-f529d174aee2:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 2,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-f529d174aee2:attack_creeper",
          "type": "memory-unit",
          "category": "system",
          "label": "attack creeper",
          "originalLabel": "attack creeper",
          "name": "attack creeper",
          "detail": "!attack(\"creeper\")",
          "rawCommand": "!attack(\"creeper\")",
          "activationCount": 1,
          "chainIds": [
            "latest-session-f529d174aee2"
          ],
          "depths": [
            3
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!attack(\"creeper\")"
          ],
          "skills": [
            {
              "command": "attack",
              "args": [
                "creeper"
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "!attack(\"creeper\")",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-f529d174aee2:gotosurface",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-f529d174aee2:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            3
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "system:attack_creeper",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-f529d174aee2:gotosurface",
            "agent:andy:chain-node:latest-session-f529d174aee2:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 3,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-f529d174aee2:gotosurface",
          "type": "memory-unit",
          "category": "system",
          "label": "!goToSurface",
          "originalLabel": "!goToSurface",
          "name": "!goToSurface",
          "detail": "!goToSurface",
          "rawCommand": "!goToSurface",
          "activationCount": 1,
          "chainIds": [
            "latest-session-f529d174aee2"
          ],
          "depths": [
            4
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!goToSurface"
          ],
          "skills": [
            {
              "command": "goToSurface",
              "args": [],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "!goToSurface",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:latest-session-f529d174aee2:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            4
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "system:gotosurface",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:latest-session-f529d174aee2:attack_creeper"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-f529d174aee2:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 4,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:latest-session-71e1d30d9a3e",
          "type": "instruction",
          "label": "pick up the water",
          "originalLabel": "pick up the water",
          "name": "pick up the water",
          "detail": "pick up the water",
          "instructionName": "pick up the water",
          "goalName": "pick up the water",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "latest-session-71e1d30d9a3e"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:chain-node:latest-session-71e1d30d9a3e:collect_water_x1"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-71e1d30d9a3e:collect_water_x1",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-71e1d30d9a3e:failure",
          "visualFamilyKey": "instruction:latest-session-71e1d30d9a3e",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-71e1d30d9a3e:failure",
            "agent:andy:chain-node:latest-session-71e1d30d9a3e:collect_water_x1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-71e1d30d9a3e:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "latest-session-71e1d30d9a3e"
          ],
          "depths": [
            2
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [],
          "lastDecodedReason": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-71e1d30d9a3e",
            "agent:andy:chain-node:latest-session-71e1d30d9a3e:collect_water_x1"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 2,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-71e1d30d9a3e:collect_water_x1",
          "type": "memory-unit",
          "category": "collect",
          "label": "collect water x1",
          "originalLabel": "collect water x1",
          "name": "collect water x1",
          "detail": "Collect 1 water.",
          "rawCommand": "!collectBlocks(\"water\", 1)",
          "activationCount": 1,
          "chainIds": [
            "latest-session-71e1d30d9a3e"
          ],
          "depths": [
            1
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!collectBlocks(\"water\", 1)"
          ],
          "skills": [
            {
              "command": "collectBlocks",
              "args": [
                "water",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "Collect 1 water.",
          "repeatCondition": "inventory progress increased but target is not reached",
          "repairCondition": "searchForBlock(\"water\") again, reposition, then retry collect x1",
          "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "searchForBlock(\"water\") again, reposition, then retry collect x1",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:latest-session-71e1d30d9a3e:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            1
          ],
          "macro": {
            "type": "collect",
            "item": "water",
            "blockToBreak": "water",
            "block_to_break": "water",
            "verifyItem": "water",
            "verify_item": "water",
            "inventoryItemToVerify": "water",
            "targetCount": 1,
            "target_count": 1,
            "successMode": "gain",
            "pureActionCommand": "!collectBlocks(\"water\", 1)",
            "pure_command": "!collectBlocks(\"water\", 1)",
            "numericalLabel": "1",
            "verifierLabel": "inventory water increased",
            "successCondition": "inventory water gained >= 1",
            "repeatCondition": "inventory progress increased but target is not reached",
            "repairCondition": "searchForBlock(\"water\") again, reposition, then retry collect x1",
            "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
            "normalizedVisualLabel": "collect water",
            "visualFamilyKey": "collect:water",
            "displayQuantity": "x1",
            "currentCounter": null
          },
          "normalizedVisualLabel": "collect water",
          "visualFamilyKey": "collect:water",
          "displayQuantity": "x1",
          "itemName": "water",
          "blockToBreak": "water",
          "verifyItem": "water",
          "targetCount": 1,
          "currentCounter": null,
          "pureActionCommand": "!collectBlocks(\"water\", 1)",
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-71e1d30d9a3e"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-71e1d30d9a3e:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 1,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:latest-session-b8e712707bfa",
          "type": "instruction",
          "label": "latest session",
          "originalLabel": "latest session",
          "name": "latest session",
          "detail": "latest session",
          "instructionName": "latest session",
          "goalName": "latest session",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "latest-session-b8e712707bfa"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-b8e712707bfa:failure",
          "visualFamilyKey": "instruction:latest-session-b8e712707bfa",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-b8e712707bfa:failure",
            "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-b8e712707bfa:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "latest-session-b8e712707bfa"
          ],
          "depths": [
            5
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [],
          "lastDecodedReason": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-b8e712707bfa",
            "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147",
            "agent:andy:chain-node:latest-session-b8e712707bfa:search_water",
            "agent:andy:chain-node:latest-session-b8e712707bfa:move_away_1",
            "agent:andy:chain-node:latest-session-b8e712707bfa:stop"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 5,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147",
          "type": "memory-unit",
          "category": "system",
          "label": "look at position 121 64 147",
          "originalLabel": "look at position 121 64 147",
          "name": "look at position 121 64 147",
          "detail": "!lookAtPosition(121, 64, 147)",
          "rawCommand": "!lookAtPosition(121, 64, 147)",
          "activationCount": 1,
          "chainIds": [
            "latest-session-b8e712707bfa"
          ],
          "depths": [
            1
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!lookAtPosition(121, 64, 147)"
          ],
          "skills": [
            {
              "command": "lookAtPosition",
              "args": [
                121,
                64,
                147
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "!lookAtPosition(121, 64, 147)",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-b8e712707bfa:search_water",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-b8e712707bfa:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            1
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "system:look_at_position_121_64_147",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-b8e712707bfa",
            "agent:andy:chain-node:latest-session-b8e712707bfa:search_water",
            "agent:andy:chain-node:latest-session-b8e712707bfa:move_away_1"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-b8e712707bfa:search_water",
            "agent:andy:chain-node:latest-session-b8e712707bfa:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 1,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-b8e712707bfa:search_water",
          "type": "memory-unit",
          "category": "search",
          "label": "search water",
          "originalLabel": "search water",
          "name": "search water",
          "detail": "Search for water within 32 blocks.",
          "rawCommand": "!searchForBlock(\"water\", 32)",
          "activationCount": 1,
          "chainIds": [
            "latest-session-b8e712707bfa"
          ],
          "depths": [
            2
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!searchForBlock(\"water\", 32)"
          ],
          "skills": [
            {
              "command": "searchForBlock",
              "args": [
                "water",
                32
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "Search for water within 32 blocks.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-b8e712707bfa:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            2
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "search:search_water",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147",
            "agent:andy:chain-node:latest-session-b8e712707bfa:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 2,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-b8e712707bfa:move_away_1",
          "type": "memory-unit",
          "category": "movement",
          "label": "move away 1",
          "originalLabel": "move away 1",
          "name": "move away 1",
          "detail": "!moveAway(1)",
          "rawCommand": "!moveAway(1)",
          "activationCount": 1,
          "chainIds": [
            "latest-session-b8e712707bfa"
          ],
          "depths": [
            3
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!moveAway(1)"
          ],
          "skills": [
            {
              "command": "moveAway",
              "args": [
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "!moveAway(1)",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-b8e712707bfa:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            3
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "movement:move_away_1",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147",
            "agent:andy:chain-node:latest-session-b8e712707bfa:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 3,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-b8e712707bfa:stop",
          "type": "memory-unit",
          "category": "system",
          "label": "!stop",
          "originalLabel": "!stop",
          "name": "!stop",
          "detail": "!stop",
          "rawCommand": "!stop",
          "activationCount": 1,
          "chainIds": [
            "latest-session-b8e712707bfa"
          ],
          "depths": [
            4
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!stop"
          ],
          "skills": [
            {
              "command": "stop",
              "args": [],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "!stop",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:latest-session-b8e712707bfa:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            4
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "system:stop",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-b8e712707bfa:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 4,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:latest-session-454de0aaf9d8",
          "type": "instruction",
          "label": "Killed andy]",
          "originalLabel": "Killed andy]",
          "name": "Killed andy]",
          "detail": "Killed andy]",
          "instructionName": "Killed andy]",
          "goalName": "Killed andy]",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "latest-session-454de0aaf9d8"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:chain-node:latest-session-454de0aaf9d8:go_to_remembered_place_last_death_position"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-454de0aaf9d8:go_to_remembered_place_last_death_position",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-454de0aaf9d8:failure",
          "visualFamilyKey": "instruction:latest-session-454de0aaf9d8",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-454de0aaf9d8:failure",
            "agent:andy:chain-node:latest-session-454de0aaf9d8:go_to_remembered_place_last_death_position"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-454de0aaf9d8:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "latest-session-454de0aaf9d8"
          ],
          "depths": [
            3
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [],
          "lastDecodedReason": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-454de0aaf9d8",
            "agent:andy:chain-node:latest-session-454de0aaf9d8:go_to_remembered_place_last_death_position",
            "agent:andy:chain-node:latest-session-454de0aaf9d8:stop"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 3,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-454de0aaf9d8:go_to_remembered_place_last_death_position",
          "type": "memory-unit",
          "category": "movement",
          "label": "go to remembered place last death position",
          "originalLabel": "go to remembered place last death position",
          "name": "go to remembered place last death position",
          "detail": "!goToRememberedPlace(\"last_death_position\")",
          "rawCommand": "!goToRememberedPlace(\"last_death_position\")",
          "activationCount": 1,
          "chainIds": [
            "latest-session-454de0aaf9d8"
          ],
          "depths": [
            1
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!goToRememberedPlace(\"last_death_position\")"
          ],
          "skills": [
            {
              "command": "goToRememberedPlace",
              "args": [
                "last_death_position"
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "!goToRememberedPlace(\"last_death_position\")",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-454de0aaf9d8:stop",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-454de0aaf9d8:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            1
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "movement:go_to_remembered_place_last_death_position",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-454de0aaf9d8"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-454de0aaf9d8:stop",
            "agent:andy:chain-node:latest-session-454de0aaf9d8:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 1,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-454de0aaf9d8:stop",
          "type": "memory-unit",
          "category": "system",
          "label": "!stop",
          "originalLabel": "!stop",
          "name": "!stop",
          "detail": "!stop",
          "rawCommand": "!stop",
          "activationCount": 1,
          "chainIds": [
            "latest-session-454de0aaf9d8"
          ],
          "depths": [
            2
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!stop"
          ],
          "skills": [
            {
              "command": "stop",
              "args": [],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "!stop",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:latest-session-454de0aaf9d8:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            2
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "system:stop",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:latest-session-454de0aaf9d8:go_to_remembered_place_last_death_position"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-454de0aaf9d8:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 2,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:latest-session-cb4f2c73f0c0",
          "type": "instruction",
          "label": "Removed 14 item(s) from player andy]",
          "originalLabel": "Removed 14 item(s) from player andy]",
          "name": "Removed 14 item(s) from player andy]",
          "detail": "Removed 14 item(s) from player andy]",
          "instructionName": "Removed 14 item(s) from player andy]",
          "goalName": "Removed 14 item(s) from player andy]",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "latest-session-cb4f2c73f0c0"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:chain-node:latest-session-cb4f2c73f0c0:stop"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-cb4f2c73f0c0:stop",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure",
          "visualFamilyKey": "instruction:latest-session-cb4f2c73f0c0",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure",
            "agent:andy:chain-node:latest-session-cb4f2c73f0c0:stop"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "latest-session-cb4f2c73f0c0"
          ],
          "depths": [
            2
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [],
          "lastDecodedReason": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-cb4f2c73f0c0",
            "agent:andy:chain-node:latest-session-cb4f2c73f0c0:stop"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 2,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-cb4f2c73f0c0:stop",
          "type": "memory-unit",
          "category": "system",
          "label": "!stop",
          "originalLabel": "!stop",
          "name": "!stop",
          "detail": "!stop",
          "rawCommand": "!stop",
          "activationCount": 1,
          "chainIds": [
            "latest-session-cb4f2c73f0c0"
          ],
          "depths": [
            1
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!stop"
          ],
          "skills": [
            {
              "command": "stop",
              "args": [],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "!stop",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            1
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "system:stop",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-cb4f2c73f0c0"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 1,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:latest-session-40823d7852fe",
          "type": "instruction",
          "label": "pick up the water",
          "originalLabel": "pick up the water",
          "name": "pick up the water",
          "detail": "pick up the water",
          "instructionName": "pick up the water",
          "goalName": "pick up the water",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "latest-session-40823d7852fe"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:chain-node:latest-session-40823d7852fe:collect_water_x1"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-40823d7852fe:collect_water_x1",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-40823d7852fe:failure",
          "visualFamilyKey": "instruction:latest-session-40823d7852fe",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-40823d7852fe:failure",
            "agent:andy:chain-node:latest-session-40823d7852fe:collect_water_x1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-40823d7852fe:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "latest-session-40823d7852fe"
          ],
          "depths": [
            3
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [],
          "lastDecodedReason": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-40823d7852fe",
            "agent:andy:chain-node:latest-session-40823d7852fe:collect_water_x1",
            "agent:andy:chain-node:latest-session-40823d7852fe:use_on_bucket_water"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 3,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-40823d7852fe:collect_water_x1",
          "type": "memory-unit",
          "category": "collect",
          "label": "collect water x1",
          "originalLabel": "collect water x1",
          "name": "collect water x1",
          "detail": "Collect 1 water.",
          "rawCommand": "!collectBlocks(\"water\", 1)",
          "activationCount": 1,
          "chainIds": [
            "latest-session-40823d7852fe"
          ],
          "depths": [
            1
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!collectBlocks(\"water\", 1)"
          ],
          "skills": [
            {
              "command": "collectBlocks",
              "args": [
                "water",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "Collect 1 water.",
          "repeatCondition": "inventory progress increased but target is not reached",
          "repairCondition": "searchForBlock(\"water\") again, reposition, then retry collect x1",
          "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "searchForBlock(\"water\") again, reposition, then retry collect x1",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-40823d7852fe:use_on_bucket_water",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-40823d7852fe:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            1
          ],
          "macro": {
            "type": "collect",
            "item": "water",
            "blockToBreak": "water",
            "block_to_break": "water",
            "verifyItem": "water",
            "verify_item": "water",
            "inventoryItemToVerify": "water",
            "targetCount": 1,
            "target_count": 1,
            "successMode": "gain",
            "pureActionCommand": "!collectBlocks(\"water\", 1)",
            "pure_command": "!collectBlocks(\"water\", 1)",
            "numericalLabel": "1",
            "verifierLabel": "inventory water increased",
            "successCondition": "inventory water gained >= 1",
            "repeatCondition": "inventory progress increased but target is not reached",
            "repairCondition": "searchForBlock(\"water\") again, reposition, then retry collect x1",
            "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
            "normalizedVisualLabel": "collect water",
            "visualFamilyKey": "collect:water",
            "displayQuantity": "x1",
            "currentCounter": null
          },
          "normalizedVisualLabel": "collect water",
          "visualFamilyKey": "collect:water",
          "displayQuantity": "x1",
          "itemName": "water",
          "blockToBreak": "water",
          "verifyItem": "water",
          "targetCount": 1,
          "currentCounter": null,
          "pureActionCommand": "!collectBlocks(\"water\", 1)",
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-40823d7852fe"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-40823d7852fe:use_on_bucket_water",
            "agent:andy:chain-node:latest-session-40823d7852fe:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 1,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-40823d7852fe:use_on_bucket_water",
          "type": "memory-unit",
          "category": "interact",
          "label": "use on bucket water",
          "originalLabel": "use on bucket water",
          "name": "use on bucket water",
          "detail": "!useOn(\"bucket\", \"water\")",
          "rawCommand": "!useOn(\"bucket\", \"water\")",
          "activationCount": 1,
          "chainIds": [
            "latest-session-40823d7852fe"
          ],
          "depths": [
            2
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!useOn(\"bucket\", \"water\")"
          ],
          "skills": [
            {
              "command": "useOn",
              "args": [
                "bucket",
                "water"
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [
            "bucket"
          ],
          "successCondition": "!useOn(\"bucket\", \"water\")",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:latest-session-40823d7852fe:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            2
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "interact:use_on_bucket_water",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:latest-session-40823d7852fe:collect_water_x1"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-40823d7852fe:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 2,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:latest-session-5dedbee92d14",
          "type": "instruction",
          "label": "pick up water",
          "originalLabel": "pick up water",
          "name": "pick up water",
          "detail": "pick up water",
          "instructionName": "pick up water",
          "goalName": "pick up water",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:chain-node:latest-session-5dedbee92d14:collect_water_x1"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-5dedbee92d14:collect_water_x1",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
          "visualFamilyKey": "instruction:latest-session-5dedbee92d14",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
            "agent:andy:chain-node:latest-session-5dedbee92d14:collect_water_x1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ],
          "depths": [
            7
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [],
          "lastDecodedReason": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-5dedbee92d14",
            "agent:andy:chain-node:latest-session-5dedbee92d14:collect_water_x1",
            "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water",
            "agent:andy:chain-node:latest-session-5dedbee92d14:look_at_position_190_71_214",
            "agent:andy:chain-node:latest-session-5dedbee92d14:search_water",
            "agent:andy:chain-node:latest-session-5dedbee92d14:go_to_coordinates_190_71_214_1",
            "agent:andy:chain-node:latest-session-5dedbee92d14:move_away_2"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 7,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:collect_water_x1",
          "type": "memory-unit",
          "category": "collect",
          "label": "collect water x1",
          "originalLabel": "collect water x1",
          "name": "collect water x1",
          "detail": "Collect 1 water.",
          "rawCommand": "!collectBlocks(\"water\", 1)",
          "activationCount": 1,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ],
          "depths": [
            1
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!collectBlocks(\"water\", 1)"
          ],
          "skills": [
            {
              "command": "collectBlocks",
              "args": [
                "water",
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "Collect 1 water.",
          "repeatCondition": "inventory progress increased but target is not reached",
          "repairCondition": "searchForBlock(\"water\") again, reposition, then retry collect x1",
          "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "searchForBlock(\"water\") again, reposition, then retry collect x1",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            1
          ],
          "macro": {
            "type": "collect",
            "item": "water",
            "blockToBreak": "water",
            "block_to_break": "water",
            "verifyItem": "water",
            "verify_item": "water",
            "inventoryItemToVerify": "water",
            "targetCount": 1,
            "target_count": 1,
            "successMode": "gain",
            "pureActionCommand": "!collectBlocks(\"water\", 1)",
            "pure_command": "!collectBlocks(\"water\", 1)",
            "numericalLabel": "1",
            "verifierLabel": "inventory water increased",
            "successCondition": "inventory water gained >= 1",
            "repeatCondition": "inventory progress increased but target is not reached",
            "repairCondition": "searchForBlock(\"water\") again, reposition, then retry collect x1",
            "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
            "normalizedVisualLabel": "collect water",
            "visualFamilyKey": "collect:water",
            "displayQuantity": "x1",
            "currentCounter": null
          },
          "normalizedVisualLabel": "collect water",
          "visualFamilyKey": "collect:water",
          "displayQuantity": "x1",
          "itemName": "water",
          "blockToBreak": "water",
          "verifyItem": "water",
          "targetCount": 1,
          "currentCounter": null,
          "pureActionCommand": "!collectBlocks(\"water\", 1)",
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills",
            "successCondition"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections",
            "repeatCondition",
            "repairCondition",
            "failCondition"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-5dedbee92d14"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water",
            "agent:andy:chain-node:latest-session-5dedbee92d14:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 1,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water",
          "type": "memory-unit",
          "category": "interact",
          "label": "use on bucket water",
          "originalLabel": "use on bucket water",
          "name": "use on bucket water",
          "detail": "!useOn(\"bucket\", \"water\")",
          "rawCommand": "!useOn(\"bucket\", \"water\")",
          "activationCount": 1,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ],
          "depths": [
            2
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!useOn(\"bucket\", \"water\")"
          ],
          "skills": [
            {
              "command": "useOn",
              "args": [
                "bucket",
                "water"
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [
            "bucket"
          ],
          "successCondition": "!useOn(\"bucket\", \"water\")",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-5dedbee92d14:look_at_position_190_71_214",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            2
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "interact:use_on_bucket_water",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:latest-session-5dedbee92d14:collect_water_x1",
            "agent:andy:chain-node:latest-session-5dedbee92d14:search_water",
            "agent:andy:chain-node:latest-session-5dedbee92d14:go_to_coordinates_190_71_214_1",
            "agent:andy:chain-node:latest-session-5dedbee92d14:move_away_2"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-5dedbee92d14:look_at_position_190_71_214",
            "agent:andy:chain-node:latest-session-5dedbee92d14:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 2,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:look_at_position_190_71_214",
          "type": "memory-unit",
          "category": "system",
          "label": "look at position 190 71 214",
          "originalLabel": "look at position 190 71 214",
          "name": "look at position 190 71 214",
          "detail": "!lookAtPosition(190, 71, 214)",
          "rawCommand": "!lookAtPosition(190, 71, 214)",
          "activationCount": 1,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ],
          "depths": [
            3
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!lookAtPosition(190, 71, 214)"
          ],
          "skills": [
            {
              "command": "lookAtPosition",
              "args": [
                190,
                71,
                214
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "!lookAtPosition(190, 71, 214)",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-5dedbee92d14:search_water",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            3
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "system:look_at_position_190_71_214",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-5dedbee92d14:search_water",
            "agent:andy:chain-node:latest-session-5dedbee92d14:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 3,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:search_water",
          "type": "memory-unit",
          "category": "search",
          "label": "search water",
          "originalLabel": "search water",
          "name": "search water",
          "detail": "Search for water within 32 blocks.",
          "rawCommand": "!searchForBlock(\"water\", 32)",
          "activationCount": 1,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ],
          "depths": [
            4
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!searchForBlock(\"water\", 32)"
          ],
          "skills": [
            {
              "command": "searchForBlock",
              "args": [
                "water",
                32
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "Search for water within 32 blocks.",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            4
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "search:search_water",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:latest-session-5dedbee92d14:look_at_position_190_71_214"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water",
            "agent:andy:chain-node:latest-session-5dedbee92d14:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 4,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:go_to_coordinates_190_71_214_1",
          "type": "memory-unit",
          "category": "movement",
          "label": "go to coordinates 190 71 214 1",
          "originalLabel": "go to coordinates 190 71 214 1",
          "name": "go to coordinates 190 71 214 1",
          "detail": "!goToCoordinates(190, 71, 214, 1)",
          "rawCommand": "!goToCoordinates(190, 71, 214, 1)",
          "activationCount": 1,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ],
          "depths": [
            5
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!goToCoordinates(190, 71, 214, 1)"
          ],
          "skills": [
            {
              "command": "goToCoordinates",
              "args": [
                190,
                71,
                214,
                1
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "!goToCoordinates(190, 71, 214, 1)",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            5
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "movement:go_to_coordinates_190_71_214_1",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water",
            "agent:andy:chain-node:latest-session-5dedbee92d14:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 5,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:move_away_2",
          "type": "memory-unit",
          "category": "movement",
          "label": "move away 2",
          "originalLabel": "move away 2",
          "name": "move away 2",
          "detail": "!moveAway(2)",
          "rawCommand": "!moveAway(2)",
          "activationCount": 1,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ],
          "depths": [
            6
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!moveAway(2)"
          ],
          "skills": [
            {
              "command": "moveAway",
              "args": [
                2
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "!moveAway(2)",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            6
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "movement:move_away_2",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water",
            "agent:andy:chain-node:latest-session-5dedbee92d14:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 6,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:latest-session-13743c67fe56",
          "type": "instruction",
          "label": "Removed 26 item(s) from player andy]",
          "originalLabel": "Removed 26 item(s) from player andy]",
          "name": "Removed 26 item(s) from player andy]",
          "detail": "Removed 26 item(s) from player andy]",
          "instructionName": "Removed 26 item(s) from player andy]",
          "goalName": "Removed 26 item(s) from player andy]",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "latest-session-13743c67fe56"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:chain-node:latest-session-13743c67fe56:stop"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-13743c67fe56:stop",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-13743c67fe56:failure",
          "visualFamilyKey": "instruction:latest-session-13743c67fe56",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-13743c67fe56:failure",
            "agent:andy:chain-node:latest-session-13743c67fe56:stop"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-13743c67fe56:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "latest-session-13743c67fe56"
          ],
          "depths": [
            3
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [],
          "lastDecodedReason": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-13743c67fe56",
            "agent:andy:chain-node:latest-session-13743c67fe56:stop",
            "agent:andy:chain-node:latest-session-13743c67fe56:use_on_bucket_water"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 3,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-13743c67fe56:stop",
          "type": "memory-unit",
          "category": "system",
          "label": "!stop",
          "originalLabel": "!stop",
          "name": "!stop",
          "detail": "!stop",
          "rawCommand": "!stop",
          "activationCount": 1,
          "chainIds": [
            "latest-session-13743c67fe56"
          ],
          "depths": [
            1
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!stop"
          ],
          "skills": [
            {
              "command": "stop",
              "args": [],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "!stop",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-13743c67fe56:use_on_bucket_water",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-13743c67fe56:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            1
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "system:stop",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-13743c67fe56"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-13743c67fe56:use_on_bucket_water",
            "agent:andy:chain-node:latest-session-13743c67fe56:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 1,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-13743c67fe56:use_on_bucket_water",
          "type": "memory-unit",
          "category": "interact",
          "label": "use on bucket water",
          "originalLabel": "use on bucket water",
          "name": "use on bucket water",
          "detail": "!useOn(\"bucket\", \"water\")",
          "rawCommand": "!useOn(\"bucket\", \"water\")",
          "activationCount": 1,
          "chainIds": [
            "latest-session-13743c67fe56"
          ],
          "depths": [
            2
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!useOn(\"bucket\", \"water\")"
          ],
          "skills": [
            {
              "command": "useOn",
              "args": [
                "bucket",
                "water"
              ],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [
            "bucket"
          ],
          "successCondition": "!useOn(\"bucket\", \"water\")",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:latest-session-13743c67fe56:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            2
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "interact:use_on_bucket_water",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:chain-node:latest-session-13743c67fe56:stop"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-13743c67fe56:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 2,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:instruction:latest-session-f3ccdbb37c10",
          "type": "instruction",
          "label": "latest session",
          "originalLabel": "latest session",
          "name": "latest session",
          "detail": "latest session",
          "instructionName": "latest session",
          "goalName": "latest session",
          "canonicalInstructionStarter": true,
          "originalInstructionNode": true,
          "activationCount": 1,
          "chainIds": [
            "latest-session-f3ccdbb37c10"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "expandsTo": [
            "agent:andy:chain-node:latest-session-f3ccdbb37c10:gotosurface"
          ],
          "requiredItems": [],
          "successCondition": "All ordered executable child nodes complete successfully.",
          "failureRepairStrategy": "Expand into ordered child nodes; stop and report the first child failure.",
          "sourceActionIndices": [],
          "failureCondition": "Any child node fails or no executable path exists.",
          "blueEdgeTarget": "agent:andy:chain-node:latest-session-f3ccdbb37c10:gotosurface",
          "redEdgeTarget": "agent:andy:chain-node:latest-session-f3ccdbb37c10:failure",
          "visualFamilyKey": "instruction:latest-session-f3ccdbb37c10",
          "hardFields": [
            "expandsTo"
          ],
          "softFields": [
            "instructionName"
          ],
          "semanticConnections": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-f3ccdbb37c10:failure",
            "agent:andy:chain-node:latest-session-f3ccdbb37c10:gotosurface"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "depth": 0,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-f3ccdbb37c10:failure",
          "type": "failure",
          "category": "failure",
          "label": "failure",
          "originalLabel": "failure",
          "name": "failure",
          "detail": "Active deterministic v1 failure node. Decodes structured failure context, routes known repairs, then returns a P-signal to the source chain.",
          "activationCount": 1,
          "chainIds": [
            "latest-session-f3ccdbb37c10"
          ],
          "depths": [
            2
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.output_failed",
              "args": []
            }
          ],
          "successCondition": "Known failure reason is repaired and source chain P-signal resumes.",
          "failureCondition": "Unknown reason or repair circuit fails; output failed.",
          "decoderRules": [
            "missing_or_unusable_crafting_table",
            "missing_craft_requirements",
            "missing_water_bucket",
            "pathfinding_or_runtime_failure"
          ],
          "repairRoutes": [
            "craftRecipe(\"crafting_table\", 1)",
            "craft/acquire parsed missing requirements",
            "runChain(\"craft a water bucket\")"
          ],
          "recentFailureContexts": [],
          "lastDecodedReason": null,
          "hardFields": [
            "successCondition"
          ],
          "softFields": [
            "decoderRules",
            "repairRoutes",
            "recentFailureContexts"
          ],
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-f3ccdbb37c10",
            "agent:andy:chain-node:latest-session-f3ccdbb37c10:gotosurface"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 2,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:latest-session-f3ccdbb37c10:gotosurface",
          "type": "memory-unit",
          "category": "system",
          "label": "!goToSurface",
          "originalLabel": "!goToSurface",
          "name": "!goToSurface",
          "detail": "!goToSurface",
          "rawCommand": "!goToSurface",
          "activationCount": 1,
          "chainIds": [
            "latest-session-f3ccdbb37c10"
          ],
          "depths": [
            1
          ],
          "feedback": "",
          "executable": true,
          "executableCommands": [
            "!goToSurface"
          ],
          "skills": [
            {
              "command": "goToSurface",
              "args": [],
              "source": "BOT_COMMANDS.md"
            }
          ],
          "requiredItems": [],
          "successCondition": "!goToSurface",
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "failureCondition": "GraphML runtime node failed or did not satisfy its success condition.",
          "failureRepairStrategy": "Stop the chain and report the failed node, command, reason, and remaining nodes.",
          "blueEdgeTarget": null,
          "redEdgeTarget": "agent:andy:chain-node:latest-session-f3ccdbb37c10:failure",
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "sourceActionIndices": [
            1
          ],
          "macro": null,
          "normalizedVisualLabel": null,
          "visualFamilyKey": "system:gotosurface",
          "displayQuantity": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "hardFields": [
            "rawCommand",
            "executableCommands",
            "skills"
          ],
          "softFields": [
            "label",
            "detail",
            "semanticConnections"
          ],
          "semanticConnections": [],
          "incomingEdges": [
            "agent:andy:instruction:latest-session-f3ccdbb37c10"
          ],
          "outgoingEdges": [
            "agent:andy:chain-node:latest-session-f3ccdbb37c10:failure"
          ],
          "macroRole": null,
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 1,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:system:actual-short-term-memory-v1",
          "type": "system",
          "category": "actual-short-term-memory",
          "label": "actual short term memory",
          "originalLabel": "actual short term memory",
          "name": "actual short term memory",
          "detail": "Session-scoped ACTION lines under bots/andy/short-term-memory/*.txt.",
          "activationCount": 1,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "depths": [
            0.3
          ],
          "executable": false,
          "executableCommands": [],
          "successCondition": "Structured ACTION lines are available for this session.",
          "failureCondition": "No session ACTION memory file exists or it has no useful placement records.",
          "semanticConnections": [],
          "skills": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location"
          ],
          "hardFields": [],
          "softFields": [],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 0.3,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:system:short-term-memory-usage-v1",
          "type": "system",
          "category": "short-term-memory-usage",
          "label": "short term memory usage",
          "originalLabel": "short term memory usage",
          "name": "short term memory usage",
          "detail": "Runtime functions that read actual short-term memory and return useful coordinates to failure repair chains.",
          "activationCount": 1,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "depths": [
            0.4
          ],
          "executable": false,
          "executableCommands": [],
          "successCondition": "A usage function returns a value usable by the next chain node.",
          "failureCondition": "The usage function cannot extract a valid value.",
          "semanticConnections": [],
          "skills": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location"
          ],
          "hardFields": [],
          "softFields": [],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 0.4,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:system:short-term-memory-efficiency-improver-v1",
          "type": "system",
          "category": "short-term-memory-efficiency-improver",
          "label": "short term memory efficiency improver",
          "originalLabel": "short term memory efficiency improver",
          "name": "short term memory efficiency improver",
          "detail": "Reserved for future logic that removes unnecessary session memory or improves lookup algorithms.",
          "activationCount": 1,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "depths": [
            0.5
          ],
          "executable": false,
          "executableCommands": [],
          "successCondition": "Reserved for v2.",
          "failureCondition": "No v1 runtime behavior.",
          "semanticConnections": [],
          "skills": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [],
          "outgoingEdges": [],
          "hardFields": [],
          "softFields": [],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": null,
          "redEdgeTarget": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 0.5,
          "sharedAcrossChains": 1
        },
        {
          "id": "agent:andy:chain-node:crafting-node-failure-v1",
          "type": "failure",
          "category": "short-term-memory-usage",
          "label": "crafting node failure",
          "originalLabel": "crafting node failure",
          "name": "crafting node failure",
          "detail": "Missing/unusable crafting table repair node. It asks STM usage to recover a placed crafting table before falling back to crafting a new one.",
          "activationCount": 12,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1",
            "seed-wooden-sword-v1",
            "task-1775236557331",
            "task-iron-sword-v1",
            "task-water-bucket-v1",
            "task-flint-and-steel-v1",
            "task-stone-shovel-v1"
          ],
          "depths": [
            3
          ],
          "executable": true,
          "executableCommands": [],
          "skills": [
            {
              "command": "failure.crafting_table_context",
              "args": []
            }
          ],
          "successCondition": "A remembered crafting table location is found and reached, then the source craft chain can resume.",
          "failureCondition": "STM has no usable crafting table coordinate; deterministic repair falls back to craftRecipe(\"crafting_table\", 1).",
          "blueEdgeTarget": "agent:andy:instruction:stm-retrieve-crafting-table-location-v1",
          "redEdgeTarget": null,
          "visualFamilyKey": "failure:crafting_table_context",
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [
            "agent:andy:unit:383caee3c405",
            "agent:andy:unit:1a710462ac3d",
            "agent:andy:unit:12c311b2c6ae",
            "agent:andy:unit:5fe10ea9e30e",
            "agent:andy:unit:f257366aeba6",
            "agent:andy:unit:72abdb0f5534",
            "agent:andy:unit:b67634719906",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_wooden_pickaxe",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_stone_pickaxe",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_furnace",
            "agent:andy:chain-node:task-stone-shovel-v1:craft_wooden_pickaxe",
            "agent:andy:chain-node:task-stone-shovel-v1:craft_stone_shovel"
          ],
          "outgoingEdges": [
            "agent:andy:instruction:stm-retrieve-crafting-table-location-v1"
          ],
          "hardFields": [],
          "softFields": [],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "storedOutputs": [],
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 3,
          "sharedAcrossChains": 7
        },
        {
          "id": "agent:andy:instruction:manual-chunk-crafting_table-1f06262c",
          "type": "memory-unit",
          "category": "manual",
          "label": "new node",
          "originalLabel": "new node",
          "name": "new node",
          "detail": "Manual chunk from selected nodes: agent:andy:unit:48acaa32aa3b, agent:andy:unit:3429ed64733a, agent:andy:unit:6fbddb5b74b9, agent:andy:unit:4b6944cf0bf2",
          "rawCommand": "",
          "activationCount": 2,
          "chainIds": [
            "manual-chunk-crafting_table-1f06262c"
          ],
          "depths": [
            0
          ],
          "executable": false,
          "executableCommands": [],
          "skills": [],
          "successCondition": "Selected chunk nodes complete successfully.",
          "failureCondition": "Any selected chunk node fails.",
          "outputItem": null,
          "requiredQuantity": null,
          "targetItem": null,
          "description": "",
          "visualPosition": {
            "x": 453.31494140625,
            "y": 853.0213528678305
          },
          "custom": true,
          "editorCreated": true,
          "semanticConnections": [],
          "requiredItems": [],
          "sourceActionIndices": [],
          "incomingEdges": [],
          "outgoingEdges": [
            "agent:andy:unit:48acaa32aa3b"
          ],
          "hardFields": [],
          "softFields": [],
          "macro": null,
          "macroRole": null,
          "itemName": null,
          "blockToBreak": null,
          "verifyItem": null,
          "targetCount": null,
          "currentCounter": null,
          "pureActionCommand": null,
          "repeatCondition": null,
          "repairCondition": null,
          "failCondition": null,
          "blueEdgeTarget": "agent:andy:unit:48acaa32aa3b",
          "redEdgeTarget": null,
          "storedOutputs": [],
          "maxAttempts": null,
          "signalModeSupported": [],
          "connectedMacroNodeIds": [],
          "subchainCalls": [],
          "expandsTo": [],
          "depth": 0,
          "sharedAcrossChains": 1
        }
      ],
      "edges": [
        {
          "id": "agent:andy:instruction:seed-wooden-sword-v1->agent:andy:chain-node:seed-wooden-sword-v1:failure:failure",
          "source": "agent:andy:instruction:seed-wooden-sword-v1",
          "target": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "seed-wooden-sword-v1"
          ]
        },
        {
          "id": "agent:andy:instruction:seed-wooden-sword-v1->agent:andy:unit:48acaa32aa3b:success",
          "source": "agent:andy:instruction:seed-wooden-sword-v1",
          "target": "agent:andy:unit:48acaa32aa3b",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "seed-wooden-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:48acaa32aa3b->agent:andy:chain-node:seed-wooden-sword-v1:failure:failure",
          "source": "agent:andy:unit:48acaa32aa3b",
          "target": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "seed-wooden-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:48acaa32aa3b->agent:andy:unit:3429ed64733a:success",
          "source": "agent:andy:unit:48acaa32aa3b",
          "target": "agent:andy:unit:3429ed64733a",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "seed-wooden-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:3429ed64733a->agent:andy:chain-node:seed-wooden-sword-v1:failure:failure",
          "source": "agent:andy:unit:3429ed64733a",
          "target": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "seed-wooden-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:3429ed64733a->agent:andy:unit:6fbddb5b74b9:success",
          "source": "agent:andy:unit:3429ed64733a",
          "target": "agent:andy:unit:6fbddb5b74b9",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "seed-wooden-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:6fbddb5b74b9->agent:andy:chain-node:seed-wooden-sword-v1:failure:failure",
          "source": "agent:andy:unit:6fbddb5b74b9",
          "target": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "seed-wooden-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:6fbddb5b74b9->agent:andy:unit:4b6944cf0bf2:success",
          "source": "agent:andy:unit:6fbddb5b74b9",
          "target": "agent:andy:unit:4b6944cf0bf2",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "seed-wooden-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:4b6944cf0bf2->agent:andy:chain-node:seed-wooden-sword-v1:failure:failure",
          "source": "agent:andy:unit:4b6944cf0bf2",
          "target": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "seed-wooden-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:4b6944cf0bf2->agent:andy:unit:e51e58097e37:success",
          "source": "agent:andy:unit:4b6944cf0bf2",
          "target": "agent:andy:unit:e51e58097e37",
          "type": "success",
          "color": "blue",
          "weight": 2,
          "chainIds": [
            "seed-wooden-sword-v1",
            "task-water-bucket-v1"
          ],
          "subchain": false,
          "reference": false
        },
        {
          "id": "agent:andy:unit:e51e58097e37->agent:andy:chain-node:seed-wooden-sword-v1:failure:failure",
          "source": "agent:andy:unit:e51e58097e37",
          "target": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "seed-wooden-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:e51e58097e37->agent:andy:unit:383caee3c405:success",
          "source": "agent:andy:unit:e51e58097e37",
          "target": "agent:andy:unit:383caee3c405",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "seed-wooden-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:383caee3c405->agent:andy:chain-node:seed-wooden-sword-v1:failure:failure",
          "source": "agent:andy:unit:383caee3c405",
          "target": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "seed-wooden-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:383caee3c405->agent:andy:unit:ca29767dacde:success",
          "source": "agent:andy:unit:383caee3c405",
          "target": "agent:andy:unit:ca29767dacde",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "seed-wooden-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:ca29767dacde->agent:andy:chain-node:seed-wooden-sword-v1:failure:failure",
          "source": "agent:andy:unit:ca29767dacde",
          "target": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "seed-wooden-sword-v1"
          ]
        },
        {
          "id": "agent:andy:instruction:task-1775236557331->agent:andy:chain-node:task-1775236557331:failure:failure",
          "source": "agent:andy:instruction:task-1775236557331",
          "target": "agent:andy:chain-node:task-1775236557331:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-1775236557331"
          ]
        },
        {
          "id": "agent:andy:instruction:task-1775236557331->agent:andy:unit:48acaa32aa3b:success",
          "source": "agent:andy:instruction:task-1775236557331",
          "target": "agent:andy:unit:48acaa32aa3b",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-1775236557331"
          ]
        },
        {
          "id": "agent:andy:unit:48acaa32aa3b->agent:andy:chain-node:task-1775236557331:failure:failure",
          "source": "agent:andy:unit:48acaa32aa3b",
          "target": "agent:andy:chain-node:task-1775236557331:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-1775236557331"
          ]
        },
        {
          "id": "agent:andy:unit:48acaa32aa3b->agent:andy:unit:f275c077278c:success",
          "source": "agent:andy:unit:48acaa32aa3b",
          "target": "agent:andy:unit:f275c077278c",
          "type": "success",
          "color": "blue",
          "weight": 2,
          "chainIds": [
            "task-1775236557331",
            "task-water-bucket-v1"
          ],
          "subchain": false,
          "reference": false
        },
        {
          "id": "agent:andy:unit:f275c077278c->agent:andy:chain-node:task-1775236557331:failure:failure",
          "source": "agent:andy:unit:f275c077278c",
          "target": "agent:andy:chain-node:task-1775236557331:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-1775236557331"
          ]
        },
        {
          "id": "agent:andy:unit:f275c077278c->agent:andy:unit:4dcbba1314e9:success",
          "source": "agent:andy:unit:f275c077278c",
          "target": "agent:andy:unit:4dcbba1314e9",
          "type": "success",
          "color": "blue",
          "weight": 2,
          "chainIds": [
            "task-1775236557331",
            "task-water-bucket-v1"
          ],
          "subchain": false,
          "reference": false
        },
        {
          "id": "agent:andy:unit:4dcbba1314e9->agent:andy:chain-node:task-1775236557331:failure:failure",
          "source": "agent:andy:unit:4dcbba1314e9",
          "target": "agent:andy:chain-node:task-1775236557331:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-1775236557331"
          ]
        },
        {
          "id": "agent:andy:unit:4dcbba1314e9->agent:andy:unit:4b6944cf0bf2:success",
          "source": "agent:andy:unit:4dcbba1314e9",
          "target": "agent:andy:unit:4b6944cf0bf2",
          "type": "success",
          "color": "blue",
          "weight": 2,
          "chainIds": [
            "task-1775236557331",
            "task-water-bucket-v1"
          ],
          "subchain": false,
          "reference": false
        },
        {
          "id": "agent:andy:unit:4b6944cf0bf2->agent:andy:chain-node:task-1775236557331:failure:failure",
          "source": "agent:andy:unit:4b6944cf0bf2",
          "target": "agent:andy:chain-node:task-1775236557331:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-1775236557331"
          ]
        },
        {
          "id": "agent:andy:unit:4b6944cf0bf2->agent:andy:unit:5f84250255ff:success",
          "source": "agent:andy:unit:4b6944cf0bf2",
          "target": "agent:andy:unit:5f84250255ff",
          "type": "success",
          "color": "blue",
          "weight": 2,
          "chainIds": [
            "task-1775236557331",
            "task-iron-sword-v1"
          ],
          "subchain": false,
          "reference": false
        },
        {
          "id": "agent:andy:unit:5f84250255ff->agent:andy:chain-node:task-1775236557331:failure:failure",
          "source": "agent:andy:unit:5f84250255ff",
          "target": "agent:andy:chain-node:task-1775236557331:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-1775236557331"
          ]
        },
        {
          "id": "agent:andy:unit:5f84250255ff->agent:andy:unit:1a710462ac3d:success",
          "source": "agent:andy:unit:5f84250255ff",
          "target": "agent:andy:unit:1a710462ac3d",
          "type": "success",
          "color": "blue",
          "weight": 2,
          "chainIds": [
            "task-1775236557331",
            "task-iron-sword-v1"
          ],
          "subchain": false,
          "reference": false
        },
        {
          "id": "agent:andy:unit:1a710462ac3d->agent:andy:chain-node:task-1775236557331:failure:failure",
          "source": "agent:andy:unit:1a710462ac3d",
          "target": "agent:andy:chain-node:task-1775236557331:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-1775236557331"
          ]
        },
        {
          "id": "agent:andy:unit:1a710462ac3d->agent:andy:unit:db8d2165dc07:success",
          "source": "agent:andy:unit:1a710462ac3d",
          "target": "agent:andy:unit:db8d2165dc07",
          "type": "success",
          "color": "blue",
          "weight": 3,
          "chainIds": [
            "task-1775236557331",
            "task-iron-sword-v1",
            "task-water-bucket-v1"
          ],
          "subchain": false,
          "reference": false
        },
        {
          "id": "agent:andy:unit:db8d2165dc07->agent:andy:chain-node:task-1775236557331:failure:failure",
          "source": "agent:andy:unit:db8d2165dc07",
          "target": "agent:andy:chain-node:task-1775236557331:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-1775236557331"
          ]
        },
        {
          "id": "agent:andy:unit:db8d2165dc07->agent:andy:unit:42decf3ba8a1:success",
          "source": "agent:andy:unit:db8d2165dc07",
          "target": "agent:andy:unit:42decf3ba8a1",
          "type": "success",
          "color": "blue",
          "weight": 3,
          "chainIds": [
            "task-1775236557331",
            "task-iron-sword-v1",
            "task-water-bucket-v1"
          ],
          "subchain": false,
          "reference": false
        },
        {
          "id": "agent:andy:unit:42decf3ba8a1->agent:andy:chain-node:task-1775236557331:failure:failure",
          "source": "agent:andy:unit:42decf3ba8a1",
          "target": "agent:andy:chain-node:task-1775236557331:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-1775236557331"
          ]
        },
        {
          "id": "agent:andy:unit:42decf3ba8a1->agent:andy:unit:12c311b2c6ae:success",
          "source": "agent:andy:unit:42decf3ba8a1",
          "target": "agent:andy:unit:12c311b2c6ae",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-1775236557331"
          ]
        },
        {
          "id": "agent:andy:unit:12c311b2c6ae->agent:andy:chain-node:task-1775236557331:failure:failure",
          "source": "agent:andy:unit:12c311b2c6ae",
          "target": "agent:andy:chain-node:task-1775236557331:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-1775236557331"
          ]
        },
        {
          "id": "agent:andy:unit:12c311b2c6ae->agent:andy:unit:96c8898d4e44:success",
          "source": "agent:andy:unit:12c311b2c6ae",
          "target": "agent:andy:unit:96c8898d4e44",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-1775236557331"
          ]
        },
        {
          "id": "agent:andy:unit:96c8898d4e44->agent:andy:chain-node:task-1775236557331:failure:failure",
          "source": "agent:andy:unit:96c8898d4e44",
          "target": "agent:andy:chain-node:task-1775236557331:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-1775236557331"
          ]
        },
        {
          "id": "agent:andy:unit:96c8898d4e44->agent:andy:unit:805ae9d3b190:success",
          "source": "agent:andy:unit:96c8898d4e44",
          "target": "agent:andy:unit:805ae9d3b190",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-1775236557331"
          ]
        },
        {
          "id": "agent:andy:unit:805ae9d3b190->agent:andy:chain-node:task-1775236557331:failure:failure",
          "source": "agent:andy:unit:805ae9d3b190",
          "target": "agent:andy:chain-node:task-1775236557331:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-1775236557331"
          ]
        },
        {
          "id": "agent:andy:instruction:task-iron-sword-v1->agent:andy:chain-node:task-iron-sword-v1:failure:failure",
          "source": "agent:andy:instruction:task-iron-sword-v1",
          "target": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:instruction:task-iron-sword-v1->agent:andy:unit:48acaa32aa3b:success",
          "source": "agent:andy:instruction:task-iron-sword-v1",
          "target": "agent:andy:unit:48acaa32aa3b",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:48acaa32aa3b->agent:andy:chain-node:task-iron-sword-v1:failure:failure",
          "source": "agent:andy:unit:48acaa32aa3b",
          "target": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:48acaa32aa3b->agent:andy:unit:baad47443670:success",
          "source": "agent:andy:unit:48acaa32aa3b",
          "target": "agent:andy:unit:baad47443670",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:baad47443670->agent:andy:chain-node:task-iron-sword-v1:failure:failure",
          "source": "agent:andy:unit:baad47443670",
          "target": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:baad47443670->agent:andy:unit:bd7c7474e149:success",
          "source": "agent:andy:unit:baad47443670",
          "target": "agent:andy:unit:bd7c7474e149",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:bd7c7474e149->agent:andy:chain-node:task-iron-sword-v1:failure:failure",
          "source": "agent:andy:unit:bd7c7474e149",
          "target": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:bd7c7474e149->agent:andy:unit:4b6944cf0bf2:success",
          "source": "agent:andy:unit:bd7c7474e149",
          "target": "agent:andy:unit:4b6944cf0bf2",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:4b6944cf0bf2->agent:andy:chain-node:task-iron-sword-v1:failure:failure",
          "source": "agent:andy:unit:4b6944cf0bf2",
          "target": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:5f84250255ff->agent:andy:chain-node:task-iron-sword-v1:failure:failure",
          "source": "agent:andy:unit:5f84250255ff",
          "target": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:1a710462ac3d->agent:andy:chain-node:task-iron-sword-v1:failure:failure",
          "source": "agent:andy:unit:1a710462ac3d",
          "target": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:db8d2165dc07->agent:andy:chain-node:task-iron-sword-v1:failure:failure",
          "source": "agent:andy:unit:db8d2165dc07",
          "target": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:42decf3ba8a1->agent:andy:chain-node:task-iron-sword-v1:failure:failure",
          "source": "agent:andy:unit:42decf3ba8a1",
          "target": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:42decf3ba8a1->agent:andy:unit:5fe10ea9e30e:success",
          "source": "agent:andy:unit:42decf3ba8a1",
          "target": "agent:andy:unit:5fe10ea9e30e",
          "type": "success",
          "color": "blue",
          "weight": 2,
          "chainIds": [
            "task-iron-sword-v1",
            "task-water-bucket-v1"
          ],
          "subchain": false,
          "reference": false
        },
        {
          "id": "agent:andy:unit:5fe10ea9e30e->agent:andy:chain-node:task-iron-sword-v1:failure:failure",
          "source": "agent:andy:unit:5fe10ea9e30e",
          "target": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:5fe10ea9e30e->agent:andy:unit:e0621a26ae98:success",
          "source": "agent:andy:unit:5fe10ea9e30e",
          "target": "agent:andy:unit:e0621a26ae98",
          "type": "success",
          "color": "blue",
          "weight": 2,
          "chainIds": [
            "task-iron-sword-v1",
            "task-water-bucket-v1"
          ],
          "subchain": false,
          "reference": false
        },
        {
          "id": "agent:andy:unit:e0621a26ae98->agent:andy:chain-node:task-iron-sword-v1:failure:failure",
          "source": "agent:andy:unit:e0621a26ae98",
          "target": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:e0621a26ae98->agent:andy:unit:f257366aeba6:success",
          "source": "agent:andy:unit:e0621a26ae98",
          "target": "agent:andy:unit:f257366aeba6",
          "type": "success",
          "color": "blue",
          "weight": 2,
          "chainIds": [
            "task-iron-sword-v1",
            "task-water-bucket-v1"
          ],
          "subchain": false,
          "reference": false
        },
        {
          "id": "agent:andy:unit:f257366aeba6->agent:andy:chain-node:task-iron-sword-v1:failure:failure",
          "source": "agent:andy:unit:f257366aeba6",
          "target": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:f257366aeba6->agent:andy:unit:ab0398d2ac46:success",
          "source": "agent:andy:unit:f257366aeba6",
          "target": "agent:andy:unit:ab0398d2ac46",
          "type": "success",
          "color": "blue",
          "weight": 2,
          "chainIds": [
            "task-iron-sword-v1",
            "task-water-bucket-v1"
          ],
          "subchain": false,
          "reference": false
        },
        {
          "id": "agent:andy:unit:ab0398d2ac46->agent:andy:chain-node:task-iron-sword-v1:failure:failure",
          "source": "agent:andy:unit:ab0398d2ac46",
          "target": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:ab0398d2ac46->agent:andy:unit:c6499d70c16f:success",
          "source": "agent:andy:unit:ab0398d2ac46",
          "target": "agent:andy:unit:c6499d70c16f",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:c6499d70c16f->agent:andy:chain-node:task-iron-sword-v1:failure:failure",
          "source": "agent:andy:unit:c6499d70c16f",
          "target": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:c6499d70c16f->agent:andy:unit:d0c6a19252fc:success",
          "source": "agent:andy:unit:c6499d70c16f",
          "target": "agent:andy:unit:d0c6a19252fc",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:d0c6a19252fc->agent:andy:chain-node:task-iron-sword-v1:failure:failure",
          "source": "agent:andy:unit:d0c6a19252fc",
          "target": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:d0c6a19252fc->agent:andy:unit:d3c622e437ff:success",
          "source": "agent:andy:unit:d0c6a19252fc",
          "target": "agent:andy:unit:d3c622e437ff",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:d3c622e437ff->agent:andy:chain-node:task-iron-sword-v1:failure:failure",
          "source": "agent:andy:unit:d3c622e437ff",
          "target": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:d3c622e437ff->agent:andy:unit:72abdb0f5534:success",
          "source": "agent:andy:unit:d3c622e437ff",
          "target": "agent:andy:unit:72abdb0f5534",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:unit:72abdb0f5534->agent:andy:chain-node:task-iron-sword-v1:failure:failure",
          "source": "agent:andy:unit:72abdb0f5534",
          "target": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-iron-sword-v1"
          ]
        },
        {
          "id": "agent:andy:instruction:task-water-bucket-v1->agent:andy:chain-node:task-water-bucket-v1:failure:failure",
          "source": "agent:andy:instruction:task-water-bucket-v1",
          "target": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:instruction:task-water-bucket-v1->agent:andy:unit:48acaa32aa3b:success",
          "source": "agent:andy:instruction:task-water-bucket-v1",
          "target": "agent:andy:unit:48acaa32aa3b",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:48acaa32aa3b->agent:andy:chain-node:task-water-bucket-v1:failure:failure",
          "source": "agent:andy:unit:48acaa32aa3b",
          "target": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:f275c077278c->agent:andy:chain-node:task-water-bucket-v1:failure:failure",
          "source": "agent:andy:unit:f275c077278c",
          "target": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:4dcbba1314e9->agent:andy:chain-node:task-water-bucket-v1:failure:failure",
          "source": "agent:andy:unit:4dcbba1314e9",
          "target": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:4b6944cf0bf2->agent:andy:chain-node:task-water-bucket-v1:failure:failure",
          "source": "agent:andy:unit:4b6944cf0bf2",
          "target": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:e51e58097e37->agent:andy:chain-node:task-water-bucket-v1:failure:failure",
          "source": "agent:andy:unit:e51e58097e37",
          "target": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:e51e58097e37->agent:andy:unit:1a710462ac3d:success",
          "source": "agent:andy:unit:e51e58097e37",
          "target": "agent:andy:unit:1a710462ac3d",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:1a710462ac3d->agent:andy:chain-node:task-water-bucket-v1:failure:failure",
          "source": "agent:andy:unit:1a710462ac3d",
          "target": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:db8d2165dc07->agent:andy:chain-node:task-water-bucket-v1:failure:failure",
          "source": "agent:andy:unit:db8d2165dc07",
          "target": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:42decf3ba8a1->agent:andy:chain-node:task-water-bucket-v1:failure:failure",
          "source": "agent:andy:unit:42decf3ba8a1",
          "target": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:5fe10ea9e30e->agent:andy:chain-node:task-water-bucket-v1:failure:failure",
          "source": "agent:andy:unit:5fe10ea9e30e",
          "target": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:e0621a26ae98->agent:andy:chain-node:task-water-bucket-v1:failure:failure",
          "source": "agent:andy:unit:e0621a26ae98",
          "target": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:f257366aeba6->agent:andy:chain-node:task-water-bucket-v1:failure:failure",
          "source": "agent:andy:unit:f257366aeba6",
          "target": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:ab0398d2ac46->agent:andy:chain-node:task-water-bucket-v1:failure:failure",
          "source": "agent:andy:unit:ab0398d2ac46",
          "target": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:ab0398d2ac46->agent:andy:unit:5e71ac8b9d2c:success",
          "source": "agent:andy:unit:ab0398d2ac46",
          "target": "agent:andy:unit:5e71ac8b9d2c",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:5e71ac8b9d2c->agent:andy:chain-node:task-water-bucket-v1:failure:failure",
          "source": "agent:andy:unit:5e71ac8b9d2c",
          "target": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:5e71ac8b9d2c->agent:andy:unit:d0c6a19252fc:success",
          "source": "agent:andy:unit:5e71ac8b9d2c",
          "target": "agent:andy:unit:d0c6a19252fc",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:d0c6a19252fc->agent:andy:chain-node:task-water-bucket-v1:failure:failure",
          "source": "agent:andy:unit:d0c6a19252fc",
          "target": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:d0c6a19252fc->agent:andy:unit:f23357081ce8:success",
          "source": "agent:andy:unit:d0c6a19252fc",
          "target": "agent:andy:unit:f23357081ce8",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:f23357081ce8->agent:andy:chain-node:task-water-bucket-v1:failure:failure",
          "source": "agent:andy:unit:f23357081ce8",
          "target": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:f23357081ce8->agent:andy:unit:b67634719906:success",
          "source": "agent:andy:unit:f23357081ce8",
          "target": "agent:andy:unit:b67634719906",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:b67634719906->agent:andy:chain-node:task-water-bucket-v1:failure:failure",
          "source": "agent:andy:unit:b67634719906",
          "target": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:b67634719906->agent:andy:unit:fdfba5c5685d:success",
          "source": "agent:andy:unit:b67634719906",
          "target": "agent:andy:unit:fdfba5c5685d",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:fdfba5c5685d->agent:andy:chain-node:task-water-bucket-v1:failure:failure",
          "source": "agent:andy:unit:fdfba5c5685d",
          "target": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:fdfba5c5685d->agent:andy:unit:8cf0285f169b:success",
          "source": "agent:andy:unit:fdfba5c5685d",
          "target": "agent:andy:unit:8cf0285f169b",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:unit:8cf0285f169b->agent:andy:chain-node:task-water-bucket-v1:failure:failure",
          "source": "agent:andy:unit:8cf0285f169b",
          "target": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-water-bucket-v1"
          ]
        },
        {
          "id": "agent:andy:instruction:task-flint-and-steel-v1->agent:andy:chain-node:task-flint-and-steel-v1:failure:failure",
          "source": "agent:andy:instruction:task-flint-and-steel-v1",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:instruction:task-flint-and-steel-v1->agent:andy:chain-node:task-flint-and-steel-v1:search_acacia_log:success",
          "source": "agent:andy:instruction:task-flint-and-steel-v1",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:search_acacia_log",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:search_acacia_log->agent:andy:chain-node:task-flint-and-steel-v1:collect_acacia_log:success",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:search_acacia_log",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:collect_acacia_log",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:search_acacia_log->agent:andy:chain-node:task-flint-and-steel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:search_acacia_log",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:collect_acacia_log->agent:andy:chain-node:task-flint-and-steel-v1:craft_acacia_planks:success",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:collect_acacia_log",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:craft_acacia_planks",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:collect_acacia_log->agent:andy:chain-node:task-flint-and-steel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:collect_acacia_log",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_acacia_planks->agent:andy:chain-node:task-flint-and-steel-v1:craft_crafting_table:success",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:craft_acacia_planks",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:craft_crafting_table",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_acacia_planks->agent:andy:chain-node:task-flint-and-steel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:craft_acacia_planks",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_crafting_table->agent:andy:chain-node:task-flint-and-steel-v1:craft_stick:success",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:craft_crafting_table",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:craft_stick",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_crafting_table->agent:andy:chain-node:task-flint-and-steel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:craft_crafting_table",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_stick->agent:andy:chain-node:task-flint-and-steel-v1:craft_wooden_pickaxe:success",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:craft_stick",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:craft_wooden_pickaxe",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_stick->agent:andy:chain-node:task-flint-and-steel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:craft_stick",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_wooden_pickaxe->agent:andy:chain-node:task-flint-and-steel-v1:search_stone:success",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:craft_wooden_pickaxe",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:search_stone",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_wooden_pickaxe->agent:andy:chain-node:task-flint-and-steel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:craft_wooden_pickaxe",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:search_stone->agent:andy:chain-node:task-flint-and-steel-v1:collect_stone_for_tools:success",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:search_stone",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:collect_stone_for_tools",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:search_stone->agent:andy:chain-node:task-flint-and-steel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:search_stone",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:collect_stone_for_tools->agent:andy:chain-node:task-flint-and-steel-v1:craft_stone_pickaxe:success",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:collect_stone_for_tools",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:craft_stone_pickaxe",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:collect_stone_for_tools->agent:andy:chain-node:task-flint-and-steel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:collect_stone_for_tools",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_stone_pickaxe->agent:andy:chain-node:task-flint-and-steel-v1:craft_furnace:success",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:craft_stone_pickaxe",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:craft_furnace",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_stone_pickaxe->agent:andy:chain-node:task-flint-and-steel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:craft_stone_pickaxe",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_furnace->agent:andy:chain-node:task-flint-and-steel-v1:search_iron_ore:success",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:craft_furnace",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:search_iron_ore",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_furnace->agent:andy:chain-node:task-flint-and-steel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:craft_furnace",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:search_iron_ore->agent:andy:chain-node:task-flint-and-steel-v1:collect_iron_ore:success",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:search_iron_ore",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:collect_iron_ore",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:search_iron_ore->agent:andy:chain-node:task-flint-and-steel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:search_iron_ore",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:collect_iron_ore->agent:andy:chain-node:task-flint-and-steel-v1:smelt_raw_iron:success",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:collect_iron_ore",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:smelt_raw_iron",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:collect_iron_ore->agent:andy:chain-node:task-flint-and-steel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:collect_iron_ore",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:smelt_raw_iron->agent:andy:chain-node:task-flint-and-steel-v1:instruction-ref:craft_stone_shovel:task_stone_shovel_v1:success",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:smelt_raw_iron",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:instruction-ref:craft_stone_shovel:task_stone_shovel_v1",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:smelt_raw_iron->agent:andy:chain-node:task-flint-and-steel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:smelt_raw_iron",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:instruction-ref:craft_stone_shovel:task_stone_shovel_v1->agent:andy:chain-node:task-flint-and-steel-v1:search_gravel:success",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:instruction-ref:craft_stone_shovel:task_stone_shovel_v1",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:search_gravel",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:instruction-ref:craft_stone_shovel:task_stone_shovel_v1->agent:andy:chain-node:task-flint-and-steel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:instruction-ref:craft_stone_shovel:task_stone_shovel_v1",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "edgeKind": "subchain_failure",
          "command": "!runChain(\"craft a stone shovel\")",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:instruction-ref:craft_stone_shovel:task_stone_shovel_v1->agent:andy:instruction:task-stone-shovel-v1:instruction-reference",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:instruction-ref:craft_stone_shovel:task_stone_shovel_v1",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "instruction-reference",
          "color": "yellow",
          "weight": 0.32,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "reference": true,
          "label": "instruction reference",
          "command": "!runChain(\"craft a stone shovel\")",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1",
          "canonicalInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1",
          "edgeKind": "instruction_reference"
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:search_gravel->agent:andy:chain-node:task-flint-and-steel-v1:collect_gravel_once:success",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:search_gravel",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:collect_gravel_once",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:search_gravel->agent:andy:chain-node:task-flint-and-steel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:search_gravel",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:collect_gravel_once->agent:andy:chain-node:task-flint-and-steel-v1:flint_appeared:success",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:collect_gravel_once",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:flint_appeared",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:collect_gravel_once->agent:andy:chain-node:task-flint-and-steel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:collect_gravel_once",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:flint_appeared->agent:andy:chain-node:task-flint-and-steel-v1:craft_flint_and_steel:success",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:flint_appeared",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:craft_flint_and_steel",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:flint_appeared->agent:andy:chain-node:task-flint-and-steel-v1:collect_gravel_once:failure",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:flint_appeared",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:collect_gravel_once",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_flint_and_steel->agent:andy:chain-node:task-flint-and-steel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:craft_flint_and_steel",
          "target": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-flint-and-steel-v1"
          ]
        },
        {
          "id": "agent:andy:instruction:goal-build-nether-portal-from-lava-pool->agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure:failure",
          "source": "agent:andy:instruction:goal-build-nether-portal-from-lava-pool",
          "target": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "goal-build-nether-portal-from-lava-pool"
          ]
        },
        {
          "id": "agent:andy:instruction:goal-build-nether-portal-from-lava-pool->agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:instruction-ref:find_portal_lava_anchor:goal_find_portal_lava_anchor_v1:success",
          "source": "agent:andy:instruction:goal-build-nether-portal-from-lava-pool",
          "target": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:instruction-ref:find_portal_lava_anchor:goal_find_portal_lava_anchor_v1",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-build-nether-portal-from-lava-pool"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:instruction-ref:find_portal_lava_anchor:goal_find_portal_lava_anchor_v1->agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure:failure",
          "source": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:instruction-ref:find_portal_lava_anchor:goal_find_portal_lava_anchor_v1",
          "target": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "goal-build-nether-portal-from-lava-pool"
          ],
          "edgeKind": "subchain_failure",
          "command": "!runChain(\"find portal lava anchor\")",
          "callsChain": "find portal lava anchor",
          "targetChainName": "find portal lava anchor",
          "targetInstructionNodeId": "agent:andy:instruction:goal-find-portal-lava-anchor-v1"
        },
        {
          "id": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:instruction-ref:find_portal_lava_anchor:goal_find_portal_lava_anchor_v1->agent:andy:instruction:goal-find-portal-lava-anchor-v1:instruction-reference",
          "source": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:instruction-ref:find_portal_lava_anchor:goal_find_portal_lava_anchor_v1",
          "target": "agent:andy:instruction:goal-find-portal-lava-anchor-v1",
          "type": "instruction-reference",
          "color": "yellow",
          "weight": 0.32,
          "chainIds": [
            "goal-build-nether-portal-from-lava-pool"
          ],
          "reference": true,
          "label": "instruction reference",
          "command": "!runChain(\"find portal lava anchor\")",
          "callsChain": "find portal lava anchor",
          "targetChainName": "find portal lava anchor",
          "targetInstructionNodeId": "agent:andy:instruction:goal-find-portal-lava-anchor-v1",
          "canonicalInstructionNodeId": "agent:andy:instruction:goal-find-portal-lava-anchor-v1",
          "edgeKind": "instruction_reference"
        },
        {
          "id": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:instruction-ref:find_portal_lava_anchor:goal_find_portal_lava_anchor_v1->agent:andy:unit:87d60130ab1f:success",
          "source": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:instruction-ref:find_portal_lava_anchor:goal_find_portal_lava_anchor_v1",
          "target": "agent:andy:unit:87d60130ab1f",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-build-nether-portal-from-lava-pool"
          ]
        },
        {
          "id": "agent:andy:unit:87d60130ab1f->agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure:failure",
          "source": "agent:andy:unit:87d60130ab1f",
          "target": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "goal-build-nether-portal-from-lava-pool"
          ]
        },
        {
          "id": "agent:andy:unit:87d60130ab1f->agent:andy:unit:2d67dcbedd53:success",
          "source": "agent:andy:unit:87d60130ab1f",
          "target": "agent:andy:unit:2d67dcbedd53",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-build-nether-portal-from-lava-pool"
          ]
        },
        {
          "id": "agent:andy:unit:2d67dcbedd53->agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure:failure",
          "source": "agent:andy:unit:2d67dcbedd53",
          "target": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "goal-build-nether-portal-from-lava-pool"
          ]
        },
        {
          "id": "agent:andy:unit:2d67dcbedd53->agent:andy:unit:97a121de02f4:success",
          "source": "agent:andy:unit:2d67dcbedd53",
          "target": "agent:andy:unit:97a121de02f4",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-build-nether-portal-from-lava-pool"
          ]
        },
        {
          "id": "agent:andy:unit:97a121de02f4->agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure:failure",
          "source": "agent:andy:unit:97a121de02f4",
          "target": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "goal-build-nether-portal-from-lava-pool"
          ]
        },
        {
          "id": "agent:andy:instruction:goal-find-portal-lava-anchor-v1->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure:failure",
          "source": "agent:andy:instruction:goal-find-portal-lava-anchor-v1",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:instruction:goal-find-portal-lava-anchor-v1->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava:success",
          "source": "agent:andy:instruction:goal-find-portal-lava-anchor-v1",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:verify_lava_pool:success",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:verify_lava_pool",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:move_search_again:failure",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:move_search_again",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:move_search_again->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava:success",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:move_search_again",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:move_search_again->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure:failure",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:move_search_again",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:verify_lava_pool->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:go_to_nearest_safe_block:success",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:verify_lava_pool",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:go_to_nearest_safe_block",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:verify_lava_pool->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava:failure",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:verify_lava_pool",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:go_to_nearest_safe_block->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:locate_the_anchor:success",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:go_to_nearest_safe_block",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:locate_the_anchor",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:go_to_nearest_safe_block->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure:failure",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:go_to_nearest_safe_block",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:locate_the_anchor->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_lava_surface_block:success",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:locate_the_anchor",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_lava_surface_block",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:locate_the_anchor->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava:failure",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:locate_the_anchor",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_lava_surface_block->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:flood_fill_lava_pool_map:success",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_lava_surface_block",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:flood_fill_lava_pool_map",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_lava_surface_block->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava:failure",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_lava_surface_block",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:flood_fill_lava_pool_map->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:identify_edge_lava:success",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:flood_fill_lava_pool_map",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:identify_edge_lava",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:flood_fill_lava_pool_map->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava:failure",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:flood_fill_lava_pool_map",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:identify_edge_lava->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_4_consecutive_edge_lava_blocks:success",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:identify_edge_lava",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_4_consecutive_edge_lava_blocks",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:identify_edge_lava->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava:failure",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:identify_edge_lava",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_4_consecutive_edge_lava_blocks->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_anchor_direction:success",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_4_consecutive_edge_lava_blocks",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_anchor_direction",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_4_consecutive_edge_lava_blocks->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava:failure",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_4_consecutive_edge_lava_blocks",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_anchor_direction->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_helper_direction:success",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_anchor_direction",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_helper_direction",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_anchor_direction->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure:failure",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_anchor_direction",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_helper_direction->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:choose_pin_lava:success",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_helper_direction",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:choose_pin_lava",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_helper_direction->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure:failure",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_helper_direction",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:choose_pin_lava->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:map_anchor_direction_to_rot:success",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:choose_pin_lava",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:map_anchor_direction_to_rot",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:choose_pin_lava->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure:failure",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:choose_pin_lava",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:map_anchor_direction_to_rot->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:store_portal_anchor_output:success",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:map_anchor_direction_to_rot",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:store_portal_anchor_output",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:map_anchor_direction_to_rot->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure:failure",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:map_anchor_direction_to_rot",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:store_portal_anchor_output->agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure:failure",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:store_portal_anchor_output",
          "target": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ]
        },
        {
          "id": "agent:andy:instruction:goal-construct-nether-portal-v1->agent:andy:chain-node:goal-construct-nether-portal-v1:failure:failure",
          "source": "agent:andy:instruction:goal-construct-nether-portal-v1",
          "target": "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ]
        },
        {
          "id": "agent:andy:instruction:goal-construct-nether-portal-v1->agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:craft_water_bucket:task_water_bucket_v1:success",
          "source": "agent:andy:instruction:goal-construct-nether-portal-v1",
          "target": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:craft_water_bucket:task_water_bucket_v1",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:craft_water_bucket:task_water_bucket_v1->agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:acquire_flint_and_steel:task_flint_and_steel_v1:success",
          "source": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:craft_water_bucket:task_water_bucket_v1",
          "target": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:acquire_flint_and_steel:task_flint_and_steel_v1",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:craft_water_bucket:task_water_bucket_v1->agent:andy:chain-node:goal-construct-nether-portal-v1:failure:failure",
          "source": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:craft_water_bucket:task_water_bucket_v1",
          "target": "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ],
          "edgeKind": "subchain_failure",
          "command": "!runChain(\"craft a water bucket\")",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:craft_water_bucket:task_water_bucket_v1->agent:andy:instruction:task-water-bucket-v1:instruction-reference",
          "source": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:craft_water_bucket:task_water_bucket_v1",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "instruction-reference",
          "color": "yellow",
          "weight": 0.32,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ],
          "reference": true,
          "label": "instruction reference",
          "command": "!runChain(\"craft a water bucket\")",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1",
          "canonicalInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1",
          "edgeKind": "instruction_reference"
        },
        {
          "id": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:acquire_flint_and_steel:task_flint_and_steel_v1->agent:andy:chain-node:goal-construct-nether-portal-v1:collect_dirt_scaffold:success",
          "source": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:acquire_flint_and_steel:task_flint_and_steel_v1",
          "target": "agent:andy:chain-node:goal-construct-nether-portal-v1:collect_dirt_scaffold",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:acquire_flint_and_steel:task_flint_and_steel_v1->agent:andy:chain-node:goal-construct-nether-portal-v1:failure:failure",
          "source": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:acquire_flint_and_steel:task_flint_and_steel_v1",
          "target": "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ],
          "edgeKind": "subchain_failure",
          "command": "!runChain(\"acquire flint and steel\")",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:acquire_flint_and_steel:task_flint_and_steel_v1->agent:andy:instruction:task-flint-and-steel-v1:instruction-reference",
          "source": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:acquire_flint_and_steel:task_flint_and_steel_v1",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "instruction-reference",
          "color": "yellow",
          "weight": 0.32,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ],
          "reference": true,
          "label": "instruction reference",
          "command": "!runChain(\"acquire flint and steel\")",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1",
          "canonicalInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1",
          "edgeKind": "instruction_reference"
        },
        {
          "id": "agent:andy:chain-node:goal-construct-nether-portal-v1:collect_dirt_scaffold->agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:build_nether_portal_from_lava_pool:goal_build_nether_portal_from_lava_pool:success",
          "source": "agent:andy:chain-node:goal-construct-nether-portal-v1:collect_dirt_scaffold",
          "target": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:build_nether_portal_from_lava_pool:goal_build_nether_portal_from_lava_pool",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-construct-nether-portal-v1:collect_dirt_scaffold->agent:andy:chain-node:goal-construct-nether-portal-v1:failure:failure",
          "source": "agent:andy:chain-node:goal-construct-nether-portal-v1:collect_dirt_scaffold",
          "target": "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:build_nether_portal_from_lava_pool:goal_build_nether_portal_from_lava_pool->agent:andy:chain-node:goal-construct-nether-portal-v1:failure:failure",
          "source": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:build_nether_portal_from_lava_pool:goal_build_nether_portal_from_lava_pool",
          "target": "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ],
          "edgeKind": "subchain_failure",
          "command": "!runChain(\"GOAL build_nether_portal_from_lava_pool\")",
          "callsChain": "GOAL build_nether_portal_from_lava_pool",
          "targetChainName": "GOAL build_nether_portal_from_lava_pool",
          "targetInstructionNodeId": "agent:andy:instruction:goal-build-nether-portal-from-lava-pool"
        },
        {
          "id": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:build_nether_portal_from_lava_pool:goal_build_nether_portal_from_lava_pool->agent:andy:instruction:goal-build-nether-portal-from-lava-pool:instruction-reference",
          "source": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:build_nether_portal_from_lava_pool:goal_build_nether_portal_from_lava_pool",
          "target": "agent:andy:instruction:goal-build-nether-portal-from-lava-pool",
          "type": "instruction-reference",
          "color": "yellow",
          "weight": 0.32,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ],
          "reference": true,
          "label": "instruction reference",
          "command": "!runChain(\"GOAL build_nether_portal_from_lava_pool\")",
          "callsChain": "GOAL build_nether_portal_from_lava_pool",
          "targetChainName": "GOAL build_nether_portal_from_lava_pool",
          "targetInstructionNodeId": "agent:andy:instruction:goal-build-nether-portal-from-lava-pool",
          "canonicalInstructionNodeId": "agent:andy:instruction:goal-build-nether-portal-from-lava-pool",
          "edgeKind": "instruction_reference"
        },
        {
          "id": "agent:andy:instruction:task-stone-shovel-v1->agent:andy:chain-node:task-stone-shovel-v1:failure:failure",
          "source": "agent:andy:instruction:task-stone-shovel-v1",
          "target": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-stone-shovel-v1"
          ]
        },
        {
          "id": "agent:andy:instruction:task-stone-shovel-v1->agent:andy:chain-node:task-stone-shovel-v1:search_acacia_log:success",
          "source": "agent:andy:instruction:task-stone-shovel-v1",
          "target": "agent:andy:chain-node:task-stone-shovel-v1:search_acacia_log",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:search_acacia_log->agent:andy:chain-node:task-stone-shovel-v1:collect_acacia_log:success",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:search_acacia_log",
          "target": "agent:andy:chain-node:task-stone-shovel-v1:collect_acacia_log",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:search_acacia_log->agent:andy:chain-node:task-stone-shovel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:search_acacia_log",
          "target": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-stone-shovel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:collect_acacia_log->agent:andy:chain-node:task-stone-shovel-v1:craft_acacia_planks:success",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:collect_acacia_log",
          "target": "agent:andy:chain-node:task-stone-shovel-v1:craft_acacia_planks",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:collect_acacia_log->agent:andy:chain-node:task-stone-shovel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:collect_acacia_log",
          "target": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-stone-shovel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:craft_acacia_planks->agent:andy:chain-node:task-stone-shovel-v1:craft_crafting_table:success",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:craft_acacia_planks",
          "target": "agent:andy:chain-node:task-stone-shovel-v1:craft_crafting_table",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:craft_acacia_planks->agent:andy:chain-node:task-stone-shovel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:craft_acacia_planks",
          "target": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-stone-shovel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:craft_crafting_table->agent:andy:chain-node:task-stone-shovel-v1:craft_stick:success",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:craft_crafting_table",
          "target": "agent:andy:chain-node:task-stone-shovel-v1:craft_stick",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:craft_crafting_table->agent:andy:chain-node:task-stone-shovel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:craft_crafting_table",
          "target": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-stone-shovel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:craft_stick->agent:andy:chain-node:task-stone-shovel-v1:craft_wooden_pickaxe:success",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:craft_stick",
          "target": "agent:andy:chain-node:task-stone-shovel-v1:craft_wooden_pickaxe",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:craft_stick->agent:andy:chain-node:task-stone-shovel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:craft_stick",
          "target": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-stone-shovel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:craft_wooden_pickaxe->agent:andy:chain-node:task-stone-shovel-v1:search_stone:success",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:craft_wooden_pickaxe",
          "target": "agent:andy:chain-node:task-stone-shovel-v1:search_stone",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:craft_wooden_pickaxe->agent:andy:chain-node:task-stone-shovel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:craft_wooden_pickaxe",
          "target": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-stone-shovel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:search_stone->agent:andy:chain-node:task-stone-shovel-v1:collect_stone_for_tools:success",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:search_stone",
          "target": "agent:andy:chain-node:task-stone-shovel-v1:collect_stone_for_tools",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:search_stone->agent:andy:chain-node:task-stone-shovel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:search_stone",
          "target": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-stone-shovel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:collect_stone_for_tools->agent:andy:chain-node:task-stone-shovel-v1:craft_stone_shovel:success",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:collect_stone_for_tools",
          "target": "agent:andy:chain-node:task-stone-shovel-v1:craft_stone_shovel",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-stone-shovel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:collect_stone_for_tools->agent:andy:chain-node:task-stone-shovel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:collect_stone_for_tools",
          "target": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-stone-shovel-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:craft_stone_shovel->agent:andy:chain-node:task-stone-shovel-v1:failure:failure",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:craft_stone_shovel",
          "target": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-stone-shovel-v1"
          ]
        },
        {
          "id": "agent:andy:instruction:task-crafting-table-v1->agent:andy:chain-node:task-crafting-table-v1:failure:failure",
          "source": "agent:andy:instruction:task-crafting-table-v1",
          "target": "agent:andy:chain-node:task-crafting-table-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-crafting-table-v1"
          ]
        },
        {
          "id": "agent:andy:instruction:task-crafting-table-v1->agent:andy:chain-node:task-crafting-table-v1:collect_oak_log:success",
          "source": "agent:andy:instruction:task-crafting-table-v1",
          "target": "agent:andy:chain-node:task-crafting-table-v1:collect_oak_log",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-crafting-table-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-crafting-table-v1:collect_oak_log->agent:andy:chain-node:task-crafting-table-v1:craft_oak_planks:success",
          "source": "agent:andy:chain-node:task-crafting-table-v1:collect_oak_log",
          "target": "agent:andy:chain-node:task-crafting-table-v1:craft_oak_planks",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-crafting-table-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-crafting-table-v1:collect_oak_log->agent:andy:chain-node:task-crafting-table-v1:failure:failure",
          "source": "agent:andy:chain-node:task-crafting-table-v1:collect_oak_log",
          "target": "agent:andy:chain-node:task-crafting-table-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-crafting-table-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-crafting-table-v1:craft_oak_planks->agent:andy:chain-node:task-crafting-table-v1:craft_crafting_table:success",
          "source": "agent:andy:chain-node:task-crafting-table-v1:craft_oak_planks",
          "target": "agent:andy:chain-node:task-crafting-table-v1:craft_crafting_table",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "task-crafting-table-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-crafting-table-v1:craft_oak_planks->agent:andy:chain-node:task-crafting-table-v1:failure:failure",
          "source": "agent:andy:chain-node:task-crafting-table-v1:craft_oak_planks",
          "target": "agent:andy:chain-node:task-crafting-table-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-crafting-table-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:task-crafting-table-v1:craft_crafting_table->agent:andy:chain-node:task-crafting-table-v1:failure:failure",
          "source": "agent:andy:chain-node:task-crafting-table-v1:craft_crafting_table",
          "target": "agent:andy:chain-node:task-crafting-table-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "task-crafting-table-v1"
          ]
        },
        {
          "id": "agent:andy:instruction:stm-retrieve-crafting-table-location-v1->agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure:failure",
          "source": "agent:andy:instruction:stm-retrieve-crafting-table-location-v1",
          "target": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ]
        },
        {
          "id": "agent:andy:instruction:stm-retrieve-crafting-table-location-v1->agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location:success",
          "source": "agent:andy:instruction:stm-retrieve-crafting-table-location-v1",
          "target": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location",
          "type": "success",
          "color": "blue",
          "weight": 2,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "label": "run STM lookup",
          "subchain": false,
          "reference": false
        },
        {
          "id": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location->agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:go_to_that_location:success",
          "source": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location",
          "target": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:go_to_that_location",
          "type": "success",
          "color": "blue",
          "weight": 2,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "label": "coordinate remembered",
          "subchain": false,
          "reference": false
        },
        {
          "id": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location->agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure:failure",
          "source": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location",
          "target": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:go_to_that_location->agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure:failure",
          "source": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:go_to_that_location",
          "target": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ]
        },
        {
          "id": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:actual_short_term_memory->agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location:success",
          "source": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:actual_short_term_memory",
          "target": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location",
          "type": "success",
          "color": "blue",
          "weight": 2,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "subchain": false,
          "reference": false
        },
        {
          "id": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:actual_short_term_memory->agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure:failure",
          "source": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:actual_short_term_memory",
          "target": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.9,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "subchain": false,
          "reference": false
        },
        {
          "id": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:short_term_memory_usage->agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location:success",
          "source": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:short_term_memory_usage",
          "target": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location",
          "type": "success",
          "color": "blue",
          "weight": 2,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "subchain": false,
          "reference": false
        },
        {
          "id": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:short_term_memory_usage->agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure:failure",
          "source": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:short_term_memory_usage",
          "target": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.9,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "subchain": false,
          "reference": false
        },
        {
          "id": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:short_term_memory_efficiency_improver->agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure:failure",
          "source": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:short_term_memory_efficiency_improver",
          "target": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.9,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "subchain": false,
          "reference": false
        },
        {
          "id": "agent:andy:instruction:latest-session-4780f929b0fe->agent:andy:chain-node:latest-session-4780f929b0fe:failure:failure",
          "source": "agent:andy:instruction:latest-session-4780f929b0fe",
          "target": "agent:andy:chain-node:latest-session-4780f929b0fe:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-4780f929b0fe"
          ]
        },
        {
          "id": "agent:andy:instruction:latest-session-4780f929b0fe->agent:andy:chain-node:latest-session-4780f929b0fe:stop:success",
          "source": "agent:andy:instruction:latest-session-4780f929b0fe",
          "target": "agent:andy:chain-node:latest-session-4780f929b0fe:stop",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-4780f929b0fe"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-4780f929b0fe:stop->agent:andy:chain-node:latest-session-4780f929b0fe:failure:failure",
          "source": "agent:andy:chain-node:latest-session-4780f929b0fe:stop",
          "target": "agent:andy:chain-node:latest-session-4780f929b0fe:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-4780f929b0fe"
          ]
        },
        {
          "id": "agent:andy:instruction:latest-session-f529d174aee2->agent:andy:chain-node:latest-session-f529d174aee2:failure:failure",
          "source": "agent:andy:instruction:latest-session-f529d174aee2",
          "target": "agent:andy:chain-node:latest-session-f529d174aee2:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-f529d174aee2"
          ]
        },
        {
          "id": "agent:andy:instruction:latest-session-f529d174aee2->agent:andy:chain-node:latest-session-f529d174aee2:go_to_remembered_place_last_death_position:success",
          "source": "agent:andy:instruction:latest-session-f529d174aee2",
          "target": "agent:andy:chain-node:latest-session-f529d174aee2:go_to_remembered_place_last_death_position",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-f529d174aee2"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-f529d174aee2:go_to_remembered_place_last_death_position->agent:andy:chain-node:latest-session-f529d174aee2:stats:success",
          "source": "agent:andy:chain-node:latest-session-f529d174aee2:go_to_remembered_place_last_death_position",
          "target": "agent:andy:chain-node:latest-session-f529d174aee2:stats",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-f529d174aee2"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-f529d174aee2:go_to_remembered_place_last_death_position->agent:andy:chain-node:latest-session-f529d174aee2:failure:failure",
          "source": "agent:andy:chain-node:latest-session-f529d174aee2:go_to_remembered_place_last_death_position",
          "target": "agent:andy:chain-node:latest-session-f529d174aee2:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-f529d174aee2"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-f529d174aee2:stats->agent:andy:chain-node:latest-session-f529d174aee2:go_to_remembered_place_last_death_position:success",
          "source": "agent:andy:chain-node:latest-session-f529d174aee2:stats",
          "target": "agent:andy:chain-node:latest-session-f529d174aee2:go_to_remembered_place_last_death_position",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-f529d174aee2"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-f529d174aee2:stats->agent:andy:chain-node:latest-session-f529d174aee2:failure:failure",
          "source": "agent:andy:chain-node:latest-session-f529d174aee2:stats",
          "target": "agent:andy:chain-node:latest-session-f529d174aee2:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-f529d174aee2"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-f529d174aee2:attack_creeper->agent:andy:chain-node:latest-session-f529d174aee2:gotosurface:success",
          "source": "agent:andy:chain-node:latest-session-f529d174aee2:attack_creeper",
          "target": "agent:andy:chain-node:latest-session-f529d174aee2:gotosurface",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-f529d174aee2"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-f529d174aee2:attack_creeper->agent:andy:chain-node:latest-session-f529d174aee2:failure:failure",
          "source": "agent:andy:chain-node:latest-session-f529d174aee2:attack_creeper",
          "target": "agent:andy:chain-node:latest-session-f529d174aee2:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-f529d174aee2"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-f529d174aee2:gotosurface->agent:andy:chain-node:latest-session-f529d174aee2:failure:failure",
          "source": "agent:andy:chain-node:latest-session-f529d174aee2:gotosurface",
          "target": "agent:andy:chain-node:latest-session-f529d174aee2:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-f529d174aee2"
          ]
        },
        {
          "id": "agent:andy:instruction:latest-session-71e1d30d9a3e->agent:andy:chain-node:latest-session-71e1d30d9a3e:failure:failure",
          "source": "agent:andy:instruction:latest-session-71e1d30d9a3e",
          "target": "agent:andy:chain-node:latest-session-71e1d30d9a3e:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-71e1d30d9a3e"
          ]
        },
        {
          "id": "agent:andy:instruction:latest-session-71e1d30d9a3e->agent:andy:chain-node:latest-session-71e1d30d9a3e:collect_water_x1:success",
          "source": "agent:andy:instruction:latest-session-71e1d30d9a3e",
          "target": "agent:andy:chain-node:latest-session-71e1d30d9a3e:collect_water_x1",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-71e1d30d9a3e"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-71e1d30d9a3e:collect_water_x1->agent:andy:chain-node:latest-session-71e1d30d9a3e:failure:failure",
          "source": "agent:andy:chain-node:latest-session-71e1d30d9a3e:collect_water_x1",
          "target": "agent:andy:chain-node:latest-session-71e1d30d9a3e:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-71e1d30d9a3e"
          ]
        },
        {
          "id": "agent:andy:instruction:latest-session-b8e712707bfa->agent:andy:chain-node:latest-session-b8e712707bfa:failure:failure",
          "source": "agent:andy:instruction:latest-session-b8e712707bfa",
          "target": "agent:andy:chain-node:latest-session-b8e712707bfa:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-b8e712707bfa"
          ]
        },
        {
          "id": "agent:andy:instruction:latest-session-b8e712707bfa->agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147:success",
          "source": "agent:andy:instruction:latest-session-b8e712707bfa",
          "target": "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-b8e712707bfa"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147->agent:andy:chain-node:latest-session-b8e712707bfa:search_water:success",
          "source": "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147",
          "target": "agent:andy:chain-node:latest-session-b8e712707bfa:search_water",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-b8e712707bfa"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147->agent:andy:chain-node:latest-session-b8e712707bfa:failure:failure",
          "source": "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147",
          "target": "agent:andy:chain-node:latest-session-b8e712707bfa:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-b8e712707bfa"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-b8e712707bfa:search_water->agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147:success",
          "source": "agent:andy:chain-node:latest-session-b8e712707bfa:search_water",
          "target": "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-b8e712707bfa"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-b8e712707bfa:search_water->agent:andy:chain-node:latest-session-b8e712707bfa:failure:failure",
          "source": "agent:andy:chain-node:latest-session-b8e712707bfa:search_water",
          "target": "agent:andy:chain-node:latest-session-b8e712707bfa:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-b8e712707bfa"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-b8e712707bfa:move_away_1->agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147:success",
          "source": "agent:andy:chain-node:latest-session-b8e712707bfa:move_away_1",
          "target": "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-b8e712707bfa"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-b8e712707bfa:move_away_1->agent:andy:chain-node:latest-session-b8e712707bfa:failure:failure",
          "source": "agent:andy:chain-node:latest-session-b8e712707bfa:move_away_1",
          "target": "agent:andy:chain-node:latest-session-b8e712707bfa:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-b8e712707bfa"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-b8e712707bfa:stop->agent:andy:chain-node:latest-session-b8e712707bfa:failure:failure",
          "source": "agent:andy:chain-node:latest-session-b8e712707bfa:stop",
          "target": "agent:andy:chain-node:latest-session-b8e712707bfa:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-b8e712707bfa"
          ]
        },
        {
          "id": "agent:andy:instruction:latest-session-454de0aaf9d8->agent:andy:chain-node:latest-session-454de0aaf9d8:failure:failure",
          "source": "agent:andy:instruction:latest-session-454de0aaf9d8",
          "target": "agent:andy:chain-node:latest-session-454de0aaf9d8:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-454de0aaf9d8"
          ]
        },
        {
          "id": "agent:andy:instruction:latest-session-454de0aaf9d8->agent:andy:chain-node:latest-session-454de0aaf9d8:go_to_remembered_place_last_death_position:success",
          "source": "agent:andy:instruction:latest-session-454de0aaf9d8",
          "target": "agent:andy:chain-node:latest-session-454de0aaf9d8:go_to_remembered_place_last_death_position",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-454de0aaf9d8"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-454de0aaf9d8:go_to_remembered_place_last_death_position->agent:andy:chain-node:latest-session-454de0aaf9d8:stop:success",
          "source": "agent:andy:chain-node:latest-session-454de0aaf9d8:go_to_remembered_place_last_death_position",
          "target": "agent:andy:chain-node:latest-session-454de0aaf9d8:stop",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-454de0aaf9d8"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-454de0aaf9d8:go_to_remembered_place_last_death_position->agent:andy:chain-node:latest-session-454de0aaf9d8:failure:failure",
          "source": "agent:andy:chain-node:latest-session-454de0aaf9d8:go_to_remembered_place_last_death_position",
          "target": "agent:andy:chain-node:latest-session-454de0aaf9d8:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-454de0aaf9d8"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-454de0aaf9d8:stop->agent:andy:chain-node:latest-session-454de0aaf9d8:failure:failure",
          "source": "agent:andy:chain-node:latest-session-454de0aaf9d8:stop",
          "target": "agent:andy:chain-node:latest-session-454de0aaf9d8:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-454de0aaf9d8"
          ]
        },
        {
          "id": "agent:andy:instruction:latest-session-cb4f2c73f0c0->agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure:failure",
          "source": "agent:andy:instruction:latest-session-cb4f2c73f0c0",
          "target": "agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-cb4f2c73f0c0"
          ]
        },
        {
          "id": "agent:andy:instruction:latest-session-cb4f2c73f0c0->agent:andy:chain-node:latest-session-cb4f2c73f0c0:stop:success",
          "source": "agent:andy:instruction:latest-session-cb4f2c73f0c0",
          "target": "agent:andy:chain-node:latest-session-cb4f2c73f0c0:stop",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-cb4f2c73f0c0"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-cb4f2c73f0c0:stop->agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure:failure",
          "source": "agent:andy:chain-node:latest-session-cb4f2c73f0c0:stop",
          "target": "agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-cb4f2c73f0c0"
          ]
        },
        {
          "id": "agent:andy:instruction:latest-session-40823d7852fe->agent:andy:chain-node:latest-session-40823d7852fe:failure:failure",
          "source": "agent:andy:instruction:latest-session-40823d7852fe",
          "target": "agent:andy:chain-node:latest-session-40823d7852fe:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-40823d7852fe"
          ]
        },
        {
          "id": "agent:andy:instruction:latest-session-40823d7852fe->agent:andy:chain-node:latest-session-40823d7852fe:collect_water_x1:success",
          "source": "agent:andy:instruction:latest-session-40823d7852fe",
          "target": "agent:andy:chain-node:latest-session-40823d7852fe:collect_water_x1",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-40823d7852fe"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-40823d7852fe:collect_water_x1->agent:andy:chain-node:latest-session-40823d7852fe:use_on_bucket_water:success",
          "source": "agent:andy:chain-node:latest-session-40823d7852fe:collect_water_x1",
          "target": "agent:andy:chain-node:latest-session-40823d7852fe:use_on_bucket_water",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-40823d7852fe"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-40823d7852fe:collect_water_x1->agent:andy:chain-node:latest-session-40823d7852fe:failure:failure",
          "source": "agent:andy:chain-node:latest-session-40823d7852fe:collect_water_x1",
          "target": "agent:andy:chain-node:latest-session-40823d7852fe:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-40823d7852fe"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-40823d7852fe:use_on_bucket_water->agent:andy:chain-node:latest-session-40823d7852fe:failure:failure",
          "source": "agent:andy:chain-node:latest-session-40823d7852fe:use_on_bucket_water",
          "target": "agent:andy:chain-node:latest-session-40823d7852fe:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-40823d7852fe"
          ]
        },
        {
          "id": "agent:andy:instruction:latest-session-5dedbee92d14->agent:andy:chain-node:latest-session-5dedbee92d14:failure:failure",
          "source": "agent:andy:instruction:latest-session-5dedbee92d14",
          "target": "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ]
        },
        {
          "id": "agent:andy:instruction:latest-session-5dedbee92d14->agent:andy:chain-node:latest-session-5dedbee92d14:collect_water_x1:success",
          "source": "agent:andy:instruction:latest-session-5dedbee92d14",
          "target": "agent:andy:chain-node:latest-session-5dedbee92d14:collect_water_x1",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:collect_water_x1->agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water:success",
          "source": "agent:andy:chain-node:latest-session-5dedbee92d14:collect_water_x1",
          "target": "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:collect_water_x1->agent:andy:chain-node:latest-session-5dedbee92d14:failure:failure",
          "source": "agent:andy:chain-node:latest-session-5dedbee92d14:collect_water_x1",
          "target": "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water->agent:andy:chain-node:latest-session-5dedbee92d14:look_at_position_190_71_214:success",
          "source": "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water",
          "target": "agent:andy:chain-node:latest-session-5dedbee92d14:look_at_position_190_71_214",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water->agent:andy:chain-node:latest-session-5dedbee92d14:failure:failure",
          "source": "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water",
          "target": "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:look_at_position_190_71_214->agent:andy:chain-node:latest-session-5dedbee92d14:search_water:success",
          "source": "agent:andy:chain-node:latest-session-5dedbee92d14:look_at_position_190_71_214",
          "target": "agent:andy:chain-node:latest-session-5dedbee92d14:search_water",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:look_at_position_190_71_214->agent:andy:chain-node:latest-session-5dedbee92d14:failure:failure",
          "source": "agent:andy:chain-node:latest-session-5dedbee92d14:look_at_position_190_71_214",
          "target": "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:search_water->agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water:success",
          "source": "agent:andy:chain-node:latest-session-5dedbee92d14:search_water",
          "target": "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:search_water->agent:andy:chain-node:latest-session-5dedbee92d14:failure:failure",
          "source": "agent:andy:chain-node:latest-session-5dedbee92d14:search_water",
          "target": "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:go_to_coordinates_190_71_214_1->agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water:success",
          "source": "agent:andy:chain-node:latest-session-5dedbee92d14:go_to_coordinates_190_71_214_1",
          "target": "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:go_to_coordinates_190_71_214_1->agent:andy:chain-node:latest-session-5dedbee92d14:failure:failure",
          "source": "agent:andy:chain-node:latest-session-5dedbee92d14:go_to_coordinates_190_71_214_1",
          "target": "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:move_away_2->agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water:success",
          "source": "agent:andy:chain-node:latest-session-5dedbee92d14:move_away_2",
          "target": "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:move_away_2->agent:andy:chain-node:latest-session-5dedbee92d14:failure:failure",
          "source": "agent:andy:chain-node:latest-session-5dedbee92d14:move_away_2",
          "target": "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ]
        },
        {
          "id": "agent:andy:instruction:latest-session-13743c67fe56->agent:andy:chain-node:latest-session-13743c67fe56:failure:failure",
          "source": "agent:andy:instruction:latest-session-13743c67fe56",
          "target": "agent:andy:chain-node:latest-session-13743c67fe56:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-13743c67fe56"
          ]
        },
        {
          "id": "agent:andy:instruction:latest-session-13743c67fe56->agent:andy:chain-node:latest-session-13743c67fe56:stop:success",
          "source": "agent:andy:instruction:latest-session-13743c67fe56",
          "target": "agent:andy:chain-node:latest-session-13743c67fe56:stop",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-13743c67fe56"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-13743c67fe56:stop->agent:andy:chain-node:latest-session-13743c67fe56:use_on_bucket_water:success",
          "source": "agent:andy:chain-node:latest-session-13743c67fe56:stop",
          "target": "agent:andy:chain-node:latest-session-13743c67fe56:use_on_bucket_water",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-13743c67fe56"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-13743c67fe56:stop->agent:andy:chain-node:latest-session-13743c67fe56:failure:failure",
          "source": "agent:andy:chain-node:latest-session-13743c67fe56:stop",
          "target": "agent:andy:chain-node:latest-session-13743c67fe56:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-13743c67fe56"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-13743c67fe56:use_on_bucket_water->agent:andy:chain-node:latest-session-13743c67fe56:failure:failure",
          "source": "agent:andy:chain-node:latest-session-13743c67fe56:use_on_bucket_water",
          "target": "agent:andy:chain-node:latest-session-13743c67fe56:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-13743c67fe56"
          ]
        },
        {
          "id": "agent:andy:instruction:latest-session-f3ccdbb37c10->agent:andy:chain-node:latest-session-f3ccdbb37c10:failure:failure",
          "source": "agent:andy:instruction:latest-session-f3ccdbb37c10",
          "target": "agent:andy:chain-node:latest-session-f3ccdbb37c10:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-f3ccdbb37c10"
          ]
        },
        {
          "id": "agent:andy:instruction:latest-session-f3ccdbb37c10->agent:andy:chain-node:latest-session-f3ccdbb37c10:gotosurface:success",
          "source": "agent:andy:instruction:latest-session-f3ccdbb37c10",
          "target": "agent:andy:chain-node:latest-session-f3ccdbb37c10:gotosurface",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "latest-session-f3ccdbb37c10"
          ]
        },
        {
          "id": "agent:andy:chain-node:latest-session-f3ccdbb37c10:gotosurface->agent:andy:chain-node:latest-session-f3ccdbb37c10:failure:failure",
          "source": "agent:andy:chain-node:latest-session-f3ccdbb37c10:gotosurface",
          "target": "agent:andy:chain-node:latest-session-f3ccdbb37c10:failure",
          "type": "failure",
          "color": "red",
          "weight": 0.45,
          "chainIds": [
            "latest-session-f3ccdbb37c10"
          ]
        },
        {
          "id": "agent:andy:chain-node:seed-wooden-sword-v1:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "seed-wooden-sword-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:seed-wooden-sword-v1:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "seed-wooden-sword-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:seed-wooden-sword-v1:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:seed-wooden-sword-v1:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "seed-wooden-sword-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:task-1775236557331:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:task-1775236557331:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "task-1775236557331"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:task-1775236557331:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:task-1775236557331:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "task-1775236557331"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:task-1775236557331:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:task-1775236557331:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "task-1775236557331"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:task-iron-sword-v1:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "task-iron-sword-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:task-iron-sword-v1:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "task-iron-sword-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:task-iron-sword-v1:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:task-iron-sword-v1:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "task-iron-sword-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:task-water-bucket-v1:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "task-water-bucket-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:task-water-bucket-v1:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:task-water-bucket-v1:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "task-water-bucket-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "goal-build-nether-portal-from-lava-pool"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "goal-build-nether-portal-from-lava-pool"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "goal-build-nether-portal-from-lava-pool"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "goal-find-portal-lava-anchor-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:goal-construct-nether-portal-v1:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:goal-construct-nether-portal-v1:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:goal-construct-nether-portal-v1:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "goal-construct-nether-portal-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "task-stone-shovel-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "task-stone-shovel-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:task-crafting-table-v1:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:task-crafting-table-v1:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "task-crafting-table-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:task-crafting-table-v1:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:task-crafting-table-v1:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "task-crafting-table-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:task-crafting-table-v1:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:task-crafting-table-v1:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "task-crafting-table-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-4780f929b0fe:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:latest-session-4780f929b0fe:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-4780f929b0fe"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-4780f929b0fe:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:latest-session-4780f929b0fe:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-4780f929b0fe"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-4780f929b0fe:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:latest-session-4780f929b0fe:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-4780f929b0fe"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-f529d174aee2:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:latest-session-f529d174aee2:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-f529d174aee2"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-f529d174aee2:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:latest-session-f529d174aee2:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-f529d174aee2"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-f529d174aee2:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:latest-session-f529d174aee2:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-f529d174aee2"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-71e1d30d9a3e:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:latest-session-71e1d30d9a3e:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-71e1d30d9a3e"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-71e1d30d9a3e:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:latest-session-71e1d30d9a3e:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-71e1d30d9a3e"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-71e1d30d9a3e:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:latest-session-71e1d30d9a3e:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-71e1d30d9a3e"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-b8e712707bfa:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:latest-session-b8e712707bfa:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-b8e712707bfa"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-b8e712707bfa:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:latest-session-b8e712707bfa:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-b8e712707bfa"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-b8e712707bfa:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:latest-session-b8e712707bfa:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-b8e712707bfa"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-454de0aaf9d8:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:latest-session-454de0aaf9d8:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-454de0aaf9d8"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-454de0aaf9d8:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:latest-session-454de0aaf9d8:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-454de0aaf9d8"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-454de0aaf9d8:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:latest-session-454de0aaf9d8:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-454de0aaf9d8"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-cb4f2c73f0c0"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-cb4f2c73f0c0"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-cb4f2c73f0c0"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-40823d7852fe:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:latest-session-40823d7852fe:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-40823d7852fe"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-40823d7852fe:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:latest-session-40823d7852fe:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-40823d7852fe"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-40823d7852fe:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:latest-session-40823d7852fe:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-40823d7852fe"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-5dedbee92d14:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-5dedbee92d14"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-13743c67fe56:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:latest-session-13743c67fe56:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-13743c67fe56"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-13743c67fe56:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:latest-session-13743c67fe56:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-13743c67fe56"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-13743c67fe56:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:latest-session-13743c67fe56:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-13743c67fe56"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-f3ccdbb37c10:failure->agent:andy:instruction:task-water-bucket-v1:success:repair:craft_a_water_bucket",
          "source": "agent:andy:chain-node:latest-session-f3ccdbb37c10:failure",
          "target": "agent:andy:instruction:task-water-bucket-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-f3ccdbb37c10"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair water bucket",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a water bucket",
          "targetChainName": "craft a water bucket",
          "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-f3ccdbb37c10:failure->agent:andy:instruction:task-flint-and-steel-v1:success:repair:acquire_flint_and_steel",
          "source": "agent:andy:chain-node:latest-session-f3ccdbb37c10:failure",
          "target": "agent:andy:instruction:task-flint-and-steel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-f3ccdbb37c10"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair flint and steel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "acquire flint and steel",
          "targetChainName": "acquire flint and steel",
          "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
        },
        {
          "id": "agent:andy:chain-node:latest-session-f3ccdbb37c10:failure->agent:andy:instruction:task-stone-shovel-v1:success:repair:craft_a_stone_shovel",
          "source": "agent:andy:chain-node:latest-session-f3ccdbb37c10:failure",
          "target": "agent:andy:instruction:task-stone-shovel-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.24,
          "chainIds": [
            "latest-session-f3ccdbb37c10"
          ],
          "edgeKind": "failure_repair_route",
          "label": "repair stone shovel",
          "condition": "deterministic failure decoder selects this repair route",
          "callsChain": "craft a stone shovel",
          "targetChainName": "craft a stone shovel",
          "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
        },
        {
          "id": "agent:andy:system:actual-short-term-memory-v1->agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location:success",
          "source": "agent:andy:system:actual-short-term-memory-v1",
          "target": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location",
          "type": "success",
          "color": "blue",
          "weight": 0.35,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "label": "read session file"
        },
        {
          "id": "agent:andy:system:short-term-memory-usage-v1->agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location:success",
          "source": "agent:andy:system:short-term-memory-usage-v1",
          "target": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location",
          "type": "success",
          "color": "blue",
          "weight": 0.35,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1"
          ],
          "label": "usage function"
        },
        {
          "id": "agent:andy:unit:383caee3c405->agent:andy:chain-node:crafting-node-failure-v1:failure:missing-crafting-table",
          "source": "agent:andy:unit:383caee3c405",
          "target": "agent:andy:chain-node:crafting-node-failure-v1",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "seed-wooden-sword-v1"
          ],
          "edgeKind": "short_term_memory_crafting_failure",
          "label": "crafting table missing",
          "condition": "craft failed because no usable crafting table was available"
        },
        {
          "id": "agent:andy:unit:1a710462ac3d->agent:andy:chain-node:crafting-node-failure-v1:failure:missing-crafting-table",
          "source": "agent:andy:unit:1a710462ac3d",
          "target": "agent:andy:chain-node:crafting-node-failure-v1",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "task-1775236557331",
            "task-iron-sword-v1",
            "task-water-bucket-v1"
          ],
          "edgeKind": "short_term_memory_crafting_failure",
          "label": "crafting table missing",
          "condition": "craft failed because no usable crafting table was available"
        },
        {
          "id": "agent:andy:unit:12c311b2c6ae->agent:andy:chain-node:crafting-node-failure-v1:failure:missing-crafting-table",
          "source": "agent:andy:unit:12c311b2c6ae",
          "target": "agent:andy:chain-node:crafting-node-failure-v1",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "task-1775236557331"
          ],
          "edgeKind": "short_term_memory_crafting_failure",
          "label": "crafting table missing",
          "condition": "craft failed because no usable crafting table was available"
        },
        {
          "id": "agent:andy:unit:5fe10ea9e30e->agent:andy:chain-node:crafting-node-failure-v1:failure:missing-crafting-table",
          "source": "agent:andy:unit:5fe10ea9e30e",
          "target": "agent:andy:chain-node:crafting-node-failure-v1",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "task-iron-sword-v1",
            "task-water-bucket-v1"
          ],
          "edgeKind": "short_term_memory_crafting_failure",
          "label": "crafting table missing",
          "condition": "craft failed because no usable crafting table was available"
        },
        {
          "id": "agent:andy:unit:f257366aeba6->agent:andy:chain-node:crafting-node-failure-v1:failure:missing-crafting-table",
          "source": "agent:andy:unit:f257366aeba6",
          "target": "agent:andy:chain-node:crafting-node-failure-v1",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "task-iron-sword-v1",
            "task-water-bucket-v1"
          ],
          "edgeKind": "short_term_memory_crafting_failure",
          "label": "crafting table missing",
          "condition": "craft failed because no usable crafting table was available"
        },
        {
          "id": "agent:andy:unit:72abdb0f5534->agent:andy:chain-node:crafting-node-failure-v1:failure:missing-crafting-table",
          "source": "agent:andy:unit:72abdb0f5534",
          "target": "agent:andy:chain-node:crafting-node-failure-v1",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "task-iron-sword-v1"
          ],
          "edgeKind": "short_term_memory_crafting_failure",
          "label": "crafting table missing",
          "condition": "craft failed because no usable crafting table was available"
        },
        {
          "id": "agent:andy:unit:b67634719906->agent:andy:chain-node:crafting-node-failure-v1:failure:missing-crafting-table",
          "source": "agent:andy:unit:b67634719906",
          "target": "agent:andy:chain-node:crafting-node-failure-v1",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "task-water-bucket-v1"
          ],
          "edgeKind": "short_term_memory_crafting_failure",
          "label": "crafting table missing",
          "condition": "craft failed because no usable crafting table was available"
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_wooden_pickaxe->agent:andy:chain-node:crafting-node-failure-v1:failure:missing-crafting-table",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:craft_wooden_pickaxe",
          "target": "agent:andy:chain-node:crafting-node-failure-v1",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "edgeKind": "short_term_memory_crafting_failure",
          "label": "crafting table missing",
          "condition": "craft failed because no usable crafting table was available"
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_stone_pickaxe->agent:andy:chain-node:crafting-node-failure-v1:failure:missing-crafting-table",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:craft_stone_pickaxe",
          "target": "agent:andy:chain-node:crafting-node-failure-v1",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "edgeKind": "short_term_memory_crafting_failure",
          "label": "crafting table missing",
          "condition": "craft failed because no usable crafting table was available"
        },
        {
          "id": "agent:andy:chain-node:task-flint-and-steel-v1:craft_furnace->agent:andy:chain-node:crafting-node-failure-v1:failure:missing-crafting-table",
          "source": "agent:andy:chain-node:task-flint-and-steel-v1:craft_furnace",
          "target": "agent:andy:chain-node:crafting-node-failure-v1",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "task-flint-and-steel-v1"
          ],
          "edgeKind": "short_term_memory_crafting_failure",
          "label": "crafting table missing",
          "condition": "craft failed because no usable crafting table was available"
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:craft_wooden_pickaxe->agent:andy:chain-node:crafting-node-failure-v1:failure:missing-crafting-table",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:craft_wooden_pickaxe",
          "target": "agent:andy:chain-node:crafting-node-failure-v1",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "task-stone-shovel-v1"
          ],
          "edgeKind": "short_term_memory_crafting_failure",
          "label": "crafting table missing",
          "condition": "craft failed because no usable crafting table was available"
        },
        {
          "id": "agent:andy:chain-node:task-stone-shovel-v1:craft_stone_shovel->agent:andy:chain-node:crafting-node-failure-v1:failure:missing-crafting-table",
          "source": "agent:andy:chain-node:task-stone-shovel-v1:craft_stone_shovel",
          "target": "agent:andy:chain-node:crafting-node-failure-v1",
          "type": "failure",
          "color": "red",
          "weight": 0.8,
          "chainIds": [
            "task-stone-shovel-v1"
          ],
          "edgeKind": "short_term_memory_crafting_failure",
          "label": "crafting table missing",
          "condition": "craft failed because no usable crafting table was available"
        },
        {
          "id": "agent:andy:chain-node:crafting-node-failure-v1->agent:andy:instruction:stm-retrieve-crafting-table-location-v1:success:stm-repair",
          "source": "agent:andy:chain-node:crafting-node-failure-v1",
          "target": "agent:andy:instruction:stm-retrieve-crafting-table-location-v1",
          "type": "success",
          "color": "blue",
          "weight": 0.7,
          "chainIds": [
            "stm-retrieve-crafting-table-location-v1",
            "seed-wooden-sword-v1",
            "task-1775236557331",
            "task-iron-sword-v1",
            "task-water-bucket-v1",
            "task-flint-and-steel-v1",
            "task-stone-shovel-v1"
          ],
          "edgeKind": "short_term_memory_failure_repair_route",
          "label": "retrieve crafting table location",
          "condition": "failure decoder selects short-term-memory usage for missing crafting table context",
          "callsChain": "retrieve crafting table location",
          "targetChainName": "retrieve crafting table location",
          "targetInstructionNodeId": "agent:andy:instruction:stm-retrieve-crafting-table-location-v1"
        },
        {
          "id": "agent:andy:unit:48acaa32aa3b->agent:andy:unit:4dcbba1314e9:success",
          "source": "agent:andy:unit:48acaa32aa3b",
          "target": "agent:andy:unit:4dcbba1314e9",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "seed-wooden-sword-v1"
          ],
          "label": null,
          "condition": null,
          "command": null,
          "custom": true,
          "editorCreated": true
        },
        {
          "id": "agent:andy:instruction:manual-chunk-crafting_table-1f06262c->agent:andy:unit:48acaa32aa3b:success",
          "source": "agent:andy:instruction:manual-chunk-crafting_table-1f06262c",
          "target": "agent:andy:unit:48acaa32aa3b",
          "type": "success",
          "color": "blue",
          "weight": 1,
          "chainIds": [
            "manual-chunk-crafting_table-1f06262c"
          ],
          "label": "chunk start"
        }
      ],
      "visualLinks": [],
      "chains": [
        {
          "id": "seed-wooden-sword-v1",
          "instruction": "craft a wooden sword and give it to me",
          "instructionNodeId": "agent:andy:instruction:seed-wooden-sword-v1",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-04-02T22:51:29.479Z",
          "updatedAt": "2026-06-02T22:21:47.274Z",
          "replayCount": 4,
          "lastScore": null,
          "chainType": "task-memory",
          "stepCount": 7,
          "orderedNodeIds": [
            "agent:andy:instruction:seed-wooden-sword-v1",
            "agent:andy:unit:48acaa32aa3b",
            "agent:andy:unit:3429ed64733a",
            "agent:andy:unit:6fbddb5b74b9",
            "agent:andy:unit:4b6944cf0bf2",
            "agent:andy:unit:e51e58097e37",
            "agent:andy:unit:383caee3c405",
            "agent:andy:unit:ca29767dacde"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:unit:48acaa32aa3b",
              "label": "search oak log",
              "originalLabel": "search oak log",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Search for oak log within 511 blocks.",
              "rawCommand": "!searchForBlock(\"oak_log\", 511)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"oak_log\", 511)"
              ],
              "skills": [
                {
                  "command": "searchForBlock",
                  "args": [
                    "oak_log",
                    511
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated seed step from the wooden-sword task memory.",
              "ok": true
            },
            {
              "index": 2,
              "nodeId": "agent:andy:unit:3429ed64733a",
              "label": "collect oak log x3",
              "originalLabel": "collect oak log x3",
              "normalizedVisualLabel": "collect oak log",
              "displayQuantity": "x3",
              "detail": "Collect 3 oak log.",
              "rawCommand": "!collectBlocks(\"oak_log\", 3)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"oak_log\", 3)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "oak_log",
                    3
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": {
                "type": "collect",
                "item": "oak_log",
                "blockToBreak": "oak_log",
                "block_to_break": "oak_log",
                "verifyItem": "oak_log",
                "verify_item": "oak_log",
                "inventoryItemToVerify": "oak_log",
                "targetCount": 3,
                "target_count": 3,
                "successMode": "gain",
                "pureActionCommand": "!collectBlocks(\"oak_log\", 1)",
                "pure_command": "!collectBlocks(\"oak_log\", 1)",
                "numericalLabel": "3",
                "verifierLabel": "inventory oak_log increased",
                "successCondition": "inventory oak_log gained >= 3",
                "repeatCondition": "inventory progress increased but target is not reached",
                "repairCondition": "searchForBlock(\"oak_log\") again, reposition, then retry collect x1",
                "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
                "normalizedVisualLabel": "collect oak log",
                "visualFamilyKey": "collect:oak_log",
                "displayQuantity": "x3",
                "currentCounter": null
              },
              "feedback": "Curated seed step from the wooden-sword task memory.",
              "ok": true
            },
            {
              "index": 3,
              "nodeId": "agent:andy:unit:6fbddb5b74b9",
              "label": "craft oak planks x2",
              "originalLabel": "craft oak planks x2",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 2 oak planks.",
              "rawCommand": "!craftRecipe(\"oak_planks\", 2)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"oak_planks\", 2)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "oak_planks",
                    2
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated seed step from the wooden-sword task memory.",
              "ok": true
            },
            {
              "index": 4,
              "nodeId": "agent:andy:unit:4b6944cf0bf2",
              "label": "craft crafting table x1",
              "originalLabel": "craft crafting table x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 1 crafting table.",
              "rawCommand": "!craftRecipe(\"crafting_table\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"crafting_table\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "crafting_table",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated seed step from the wooden-sword task memory.",
              "ok": true
            },
            {
              "index": 5,
              "nodeId": "agent:andy:unit:e51e58097e37",
              "label": "craft stick x1",
              "originalLabel": "craft stick x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 1 stick.",
              "rawCommand": "!craftRecipe(\"stick\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"stick\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "stick",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated seed step from the wooden-sword task memory.",
              "ok": true
            },
            {
              "index": 6,
              "nodeId": "agent:andy:unit:383caee3c405",
              "label": "craft wooden sword x1",
              "originalLabel": "craft wooden sword x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 1 wooden sword.",
              "rawCommand": "!craftRecipe(\"wooden_sword\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"wooden_sword\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "wooden_sword",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated seed step from the wooden-sword task memory.",
              "ok": true
            },
            {
              "index": 7,
              "nodeId": "agent:andy:unit:ca29767dacde",
              "label": "give wooden sword x1",
              "originalLabel": "give wooden sword x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Deliver 1 wooden sword to current requester.",
              "rawCommand": "!givePlayer(\"<current_sender>\", \"wooden_sword\", 1)",
              "category": "handoff",
              "executableCommands": [
                "!givePlayer(\"<current_sender>\", \"wooden_sword\", 1)"
              ],
              "skills": [
                {
                  "command": "givePlayer",
                  "args": [
                    "<current_sender>",
                    "wooden_sword",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated seed step from the wooden-sword task memory.",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:seed-wooden-sword-v1",
            "agent:andy:unit:48acaa32aa3b",
            "agent:andy:unit:3429ed64733a",
            "agent:andy:unit:6fbddb5b74b9",
            "agent:andy:unit:4b6944cf0bf2",
            "agent:andy:unit:e51e58097e37",
            "agent:andy:unit:383caee3c405",
            "agent:andy:unit:ca29767dacde",
            "agent:andy:chain-node:seed-wooden-sword-v1:failure",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1",
            "agent:andy:chain-node:crafting-node-failure-v1",
            "agent:andy:instruction:stm-retrieve-crafting-table-location-v1",
            "agent:andy:unit:4dcbba1314e9"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:seed-wooden-sword-v1:failure",
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "edgeCount": 21,
          "hasFailureEdges": true
        },
        {
          "id": "task-1775236557331",
          "instruction": "get me a stone axe",
          "instructionNodeId": "agent:andy:instruction:task-1775236557331",
          "sourcePlayer": "Piderise",
          "createdAt": "2026-04-03T17:13:40.886Z",
          "updatedAt": "2026-05-12T00:11:17.013Z",
          "replayCount": 2,
          "lastScore": null,
          "chainType": "task-memory",
          "stepCount": 11,
          "orderedNodeIds": [
            "agent:andy:instruction:task-1775236557331",
            "agent:andy:unit:48acaa32aa3b",
            "agent:andy:unit:f275c077278c",
            "agent:andy:unit:4dcbba1314e9",
            "agent:andy:unit:4b6944cf0bf2",
            "agent:andy:unit:5f84250255ff",
            "agent:andy:unit:1a710462ac3d",
            "agent:andy:unit:db8d2165dc07",
            "agent:andy:unit:42decf3ba8a1",
            "agent:andy:unit:12c311b2c6ae",
            "agent:andy:unit:96c8898d4e44",
            "agent:andy:unit:805ae9d3b190"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:unit:48acaa32aa3b",
              "label": "search oak log",
              "originalLabel": "search oak log",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Search for oak log within 511 blocks.",
              "rawCommand": "!searchForBlock(\"oak_log\", 511)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"oak_log\", 511)"
              ],
              "skills": [
                {
                  "command": "searchForBlock",
                  "args": [
                    "oak_log",
                    511
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "",
              "ok": true
            },
            {
              "index": 2,
              "nodeId": "agent:andy:unit:f275c077278c",
              "label": "collect oak log x4",
              "originalLabel": "collect oak log x4",
              "normalizedVisualLabel": "collect oak log",
              "displayQuantity": "x4",
              "detail": "Collect 4 oak log.",
              "rawCommand": "!collectBlocks(\"oak_log\", 4)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"oak_log\", 4)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "oak_log",
                    4
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": {
                "type": "collect",
                "item": "oak_log",
                "blockToBreak": "oak_log",
                "block_to_break": "oak_log",
                "verifyItem": "oak_log",
                "verify_item": "oak_log",
                "inventoryItemToVerify": "oak_log",
                "targetCount": 4,
                "target_count": 4,
                "successMode": "gain",
                "pureActionCommand": "!collectBlocks(\"oak_log\", 1)",
                "pure_command": "!collectBlocks(\"oak_log\", 1)",
                "numericalLabel": "4",
                "verifierLabel": "inventory oak_log increased",
                "successCondition": "inventory oak_log gained >= 4",
                "repeatCondition": "inventory progress increased but target is not reached",
                "repairCondition": "searchForBlock(\"oak_log\") again, reposition, then retry collect x1",
                "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
                "normalizedVisualLabel": "collect oak log",
                "visualFamilyKey": "collect:oak_log",
                "displayQuantity": "x4",
                "currentCounter": null
              },
              "feedback": "",
              "ok": true
            },
            {
              "index": 3,
              "nodeId": "agent:andy:unit:4dcbba1314e9",
              "label": "craft oak planks x4",
              "originalLabel": "craft oak planks x4",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 4 oak planks.",
              "rawCommand": "!craftRecipe(\"oak_planks\", 4)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"oak_planks\", 4)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "oak_planks",
                    4
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "",
              "ok": true
            },
            {
              "index": 4,
              "nodeId": "agent:andy:unit:4b6944cf0bf2",
              "label": "craft crafting table x1",
              "originalLabel": "craft crafting table x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 1 crafting table.",
              "rawCommand": "!craftRecipe(\"crafting_table\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"crafting_table\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "crafting_table",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "",
              "ok": true
            },
            {
              "index": 5,
              "nodeId": "agent:andy:unit:5f84250255ff",
              "label": "craft stick x2",
              "originalLabel": "craft stick x2",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 2 stick.",
              "rawCommand": "!craftRecipe(\"stick\", 2)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"stick\", 2)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "stick",
                    2
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "",
              "ok": true
            },
            {
              "index": 6,
              "nodeId": "agent:andy:unit:1a710462ac3d",
              "label": "craft wooden pickaxe x1",
              "originalLabel": "craft wooden pickaxe x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 1 wooden pickaxe.",
              "rawCommand": "!craftRecipe(\"wooden_pickaxe\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"wooden_pickaxe\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "wooden_pickaxe",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "",
              "ok": true
            },
            {
              "index": 7,
              "nodeId": "agent:andy:unit:db8d2165dc07",
              "label": "search stone",
              "originalLabel": "search stone",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Search for stone within 511 blocks.",
              "rawCommand": "!searchForBlock(\"stone\", 511)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"stone\", 511)"
              ],
              "skills": [
                {
                  "command": "searchForBlock",
                  "args": [
                    "stone",
                    511
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Action output:\nFound stone at (-28, 101, 17). Navigating...\nFound non-destructive path.\nYou have reached at -28, 101, 17.\n",
              "ok": true
            },
            {
              "index": 8,
              "nodeId": "agent:andy:unit:42decf3ba8a1",
              "label": "collect stone x3",
              "originalLabel": "collect stone x3",
              "normalizedVisualLabel": "collect stone",
              "displayQuantity": "x3",
              "detail": "Collect 3 stone.",
              "rawCommand": "!collectBlocks(\"stone\", 3)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"stone\", 3)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "stone",
                    3
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": {
                "type": "collect",
                "item": "stone",
                "blockToBreak": "stone",
                "block_to_break": "stone",
                "verifyItem": "cobblestone",
                "verify_item": "cobblestone",
                "inventoryItemToVerify": "cobblestone",
                "targetCount": 3,
                "target_count": 3,
                "successMode": "gain",
                "pureActionCommand": "!collectBlocks(\"stone\", 1)",
                "pure_command": "!collectBlocks(\"stone\", 1)",
                "numericalLabel": "3",
                "verifierLabel": "inventory cobblestone increased",
                "successCondition": "inventory cobblestone gained >= 3",
                "repeatCondition": "inventory progress increased but target is not reached",
                "repairCondition": "searchForBlock(\"stone\") again, reposition, then retry collect x1",
                "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
                "normalizedVisualLabel": "collect stone",
                "visualFamilyKey": "collect:stone",
                "displayQuantity": "x3",
                "currentCounter": null
              },
              "feedback": "Action output:\nCollected 3 stone.\n",
              "ok": true
            },
            {
              "index": 9,
              "nodeId": "agent:andy:unit:12c311b2c6ae",
              "label": "craft stone axe x1",
              "originalLabel": "craft stone axe x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 1 stone axe.",
              "rawCommand": "!craftRecipe(\"stone_axe\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"stone_axe\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "stone_axe",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Action output:\nPlaced crafting_table at (-30, 101, 17).\nSuccessfully crafted stone_axe, you now have 1 stone_axe.\nCollected 1 crafting_table.\n",
              "ok": true
            },
            {
              "index": 10,
              "nodeId": "agent:andy:unit:96c8898d4e44",
              "label": "move away 3",
              "originalLabel": "move away 3",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!moveAway(3)",
              "rawCommand": "!moveAway(3)",
              "category": "movement",
              "executableCommands": [
                "!moveAway(3)"
              ],
              "skills": [
                {
                  "command": "moveAway",
                  "args": [
                    3
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Action output:\nFound non-destructive path.\nMoved away from (-29, 101, 17) to (-26, 103, 17).\n",
              "ok": true
            },
            {
              "index": 11,
              "nodeId": "agent:andy:unit:805ae9d3b190",
              "label": "give stone axe x1",
              "originalLabel": "give stone axe x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Deliver 1 stone axe to current requester.",
              "rawCommand": "!givePlayer(\"<current_sender>\", \"stone_axe\", 1)",
              "category": "handoff",
              "executableCommands": [
                "!givePlayer(\"<current_sender>\", \"stone_axe\", 1)"
              ],
              "skills": [
                {
                  "command": "givePlayer",
                  "args": [
                    "<current_sender>",
                    "stone_axe",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:task-1775236557331",
            "agent:andy:unit:48acaa32aa3b",
            "agent:andy:unit:f275c077278c",
            "agent:andy:unit:4dcbba1314e9",
            "agent:andy:unit:4b6944cf0bf2",
            "agent:andy:unit:5f84250255ff",
            "agent:andy:unit:1a710462ac3d",
            "agent:andy:unit:db8d2165dc07",
            "agent:andy:unit:42decf3ba8a1",
            "agent:andy:unit:12c311b2c6ae",
            "agent:andy:unit:96c8898d4e44",
            "agent:andy:unit:805ae9d3b190",
            "agent:andy:chain-node:task-1775236557331:failure",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1",
            "agent:andy:chain-node:crafting-node-failure-v1",
            "agent:andy:instruction:stm-retrieve-crafting-table-location-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:task-1775236557331:failure",
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "edgeCount": 29,
          "hasFailureEdges": true
        },
        {
          "id": "task-iron-sword-v1",
          "instruction": "craft an iron sword",
          "instructionNodeId": "agent:andy:instruction:task-iron-sword-v1",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-04-04T18:59:38.333Z",
          "updatedAt": "2026-05-12T00:17:46.183Z",
          "replayCount": 1,
          "lastScore": null,
          "chainType": "task-memory",
          "stepCount": 16,
          "orderedNodeIds": [
            "agent:andy:instruction:task-iron-sword-v1",
            "agent:andy:unit:48acaa32aa3b",
            "agent:andy:unit:baad47443670",
            "agent:andy:unit:bd7c7474e149",
            "agent:andy:unit:4b6944cf0bf2",
            "agent:andy:unit:5f84250255ff",
            "agent:andy:unit:1a710462ac3d",
            "agent:andy:unit:db8d2165dc07",
            "agent:andy:unit:42decf3ba8a1",
            "agent:andy:unit:5fe10ea9e30e",
            "agent:andy:unit:e0621a26ae98",
            "agent:andy:unit:f257366aeba6",
            "agent:andy:unit:ab0398d2ac46",
            "agent:andy:unit:c6499d70c16f",
            "agent:andy:unit:d0c6a19252fc",
            "agent:andy:unit:d3c622e437ff",
            "agent:andy:unit:72abdb0f5534"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:unit:48acaa32aa3b",
              "label": "search oak log",
              "originalLabel": "search oak log",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Search for oak log within 511 blocks.",
              "rawCommand": "!searchForBlock(\"oak_log\", 511)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"oak_log\", 511)"
              ],
              "skills": [
                {
                  "command": "searchForBlock",
                  "args": [
                    "oak_log",
                    511
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 2,
              "nodeId": "agent:andy:unit:baad47443670",
              "label": "collect oak log x5",
              "originalLabel": "collect oak log x5",
              "normalizedVisualLabel": "collect oak log",
              "displayQuantity": "x5",
              "detail": "Collect 5 oak log.",
              "rawCommand": "!collectBlocks(\"oak_log\", 5)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"oak_log\", 5)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "oak_log",
                    5
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": {
                "type": "collect",
                "item": "oak_log",
                "blockToBreak": "oak_log",
                "block_to_break": "oak_log",
                "verifyItem": "oak_log",
                "verify_item": "oak_log",
                "inventoryItemToVerify": "oak_log",
                "targetCount": 5,
                "target_count": 5,
                "successMode": "gain",
                "pureActionCommand": "!collectBlocks(\"oak_log\", 1)",
                "pure_command": "!collectBlocks(\"oak_log\", 1)",
                "numericalLabel": "5",
                "verifierLabel": "inventory oak_log increased",
                "successCondition": "inventory oak_log gained >= 5",
                "repeatCondition": "inventory progress increased but target is not reached",
                "repairCondition": "searchForBlock(\"oak_log\") again, reposition, then retry collect x1",
                "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
                "normalizedVisualLabel": "collect oak log",
                "visualFamilyKey": "collect:oak_log",
                "displayQuantity": "x5",
                "currentCounter": null
              },
              "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 3,
              "nodeId": "agent:andy:unit:bd7c7474e149",
              "label": "craft oak planks x3",
              "originalLabel": "craft oak planks x3",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 3 oak planks.",
              "rawCommand": "!craftRecipe(\"oak_planks\", 3)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"oak_planks\", 3)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "oak_planks",
                    3
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 4,
              "nodeId": "agent:andy:unit:4b6944cf0bf2",
              "label": "craft crafting table x1",
              "originalLabel": "craft crafting table x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 1 crafting table.",
              "rawCommand": "!craftRecipe(\"crafting_table\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"crafting_table\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "crafting_table",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 5,
              "nodeId": "agent:andy:unit:5f84250255ff",
              "label": "craft stick x2",
              "originalLabel": "craft stick x2",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 2 stick.",
              "rawCommand": "!craftRecipe(\"stick\", 2)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"stick\", 2)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "stick",
                    2
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 6,
              "nodeId": "agent:andy:unit:1a710462ac3d",
              "label": "craft wooden pickaxe x1",
              "originalLabel": "craft wooden pickaxe x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 1 wooden pickaxe.",
              "rawCommand": "!craftRecipe(\"wooden_pickaxe\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"wooden_pickaxe\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "wooden_pickaxe",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 7,
              "nodeId": "agent:andy:unit:db8d2165dc07",
              "label": "search stone",
              "originalLabel": "search stone",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Search for stone within 511 blocks.",
              "rawCommand": "!searchForBlock(\"stone\", 511)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"stone\", 511)"
              ],
              "skills": [
                {
                  "command": "searchForBlock",
                  "args": [
                    "stone",
                    511
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 8,
              "nodeId": "agent:andy:unit:42decf3ba8a1",
              "label": "collect stone x3",
              "originalLabel": "collect stone x3",
              "normalizedVisualLabel": "collect stone",
              "displayQuantity": "x3",
              "detail": "Collect 3 stone.",
              "rawCommand": "!collectBlocks(\"stone\", 3)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"stone\", 3)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "stone",
                    3
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": {
                "type": "collect",
                "item": "stone",
                "blockToBreak": "stone",
                "block_to_break": "stone",
                "verifyItem": "cobblestone",
                "verify_item": "cobblestone",
                "inventoryItemToVerify": "cobblestone",
                "targetCount": 3,
                "target_count": 3,
                "successMode": "gain",
                "pureActionCommand": "!collectBlocks(\"stone\", 1)",
                "pure_command": "!collectBlocks(\"stone\", 1)",
                "numericalLabel": "3",
                "verifierLabel": "inventory cobblestone increased",
                "successCondition": "inventory cobblestone gained >= 3",
                "repeatCondition": "inventory progress increased but target is not reached",
                "repairCondition": "searchForBlock(\"stone\") again, reposition, then retry collect x1",
                "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
                "normalizedVisualLabel": "collect stone",
                "visualFamilyKey": "collect:stone",
                "displayQuantity": "x3",
                "currentCounter": null
              },
              "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 9,
              "nodeId": "agent:andy:unit:5fe10ea9e30e",
              "label": "craft stone pickaxe x1",
              "originalLabel": "craft stone pickaxe x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 1 stone pickaxe.",
              "rawCommand": "!craftRecipe(\"stone_pickaxe\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"stone_pickaxe\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "stone_pickaxe",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 10,
              "nodeId": "agent:andy:unit:e0621a26ae98",
              "label": "collect stone x8",
              "originalLabel": "collect stone x8",
              "normalizedVisualLabel": "collect stone",
              "displayQuantity": "x8",
              "detail": "Collect 8 stone.",
              "rawCommand": "!collectBlocks(\"stone\", 8)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"stone\", 8)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "stone",
                    8
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": {
                "type": "collect",
                "item": "stone",
                "blockToBreak": "stone",
                "block_to_break": "stone",
                "verifyItem": "cobblestone",
                "verify_item": "cobblestone",
                "inventoryItemToVerify": "cobblestone",
                "targetCount": 8,
                "target_count": 8,
                "successMode": "gain",
                "pureActionCommand": "!collectBlocks(\"stone\", 1)",
                "pure_command": "!collectBlocks(\"stone\", 1)",
                "numericalLabel": "8",
                "verifierLabel": "inventory cobblestone increased",
                "successCondition": "inventory cobblestone gained >= 8",
                "repeatCondition": "inventory progress increased but target is not reached",
                "repairCondition": "searchForBlock(\"stone\") again, reposition, then retry collect x1",
                "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
                "normalizedVisualLabel": "collect stone",
                "visualFamilyKey": "collect:stone",
                "displayQuantity": "x8",
                "currentCounter": null
              },
              "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 11,
              "nodeId": "agent:andy:unit:f257366aeba6",
              "label": "craft furnace x1",
              "originalLabel": "craft furnace x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 1 furnace.",
              "rawCommand": "!craftRecipe(\"furnace\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"furnace\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "furnace",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 12,
              "nodeId": "agent:andy:unit:ab0398d2ac46",
              "label": "search iron ore",
              "originalLabel": "search iron ore",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Search for iron ore within 511 blocks.",
              "rawCommand": "!searchForBlock(\"iron_ore\", 511)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"iron_ore\", 511)"
              ],
              "skills": [
                {
                  "command": "searchForBlock",
                  "args": [
                    "iron_ore",
                    511
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 13,
              "nodeId": "agent:andy:unit:c6499d70c16f",
              "label": "collect iron ore x2",
              "originalLabel": "collect iron ore x2",
              "normalizedVisualLabel": "collect iron ore",
              "displayQuantity": "x2",
              "detail": "Collect 2 iron ore.",
              "rawCommand": "!collectBlocks(\"iron_ore\", 2)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"iron_ore\", 2)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "iron_ore",
                    2
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": {
                "type": "collect",
                "item": "iron_ore",
                "blockToBreak": "iron_ore",
                "block_to_break": "iron_ore",
                "verifyItem": "raw_iron",
                "verify_item": "raw_iron",
                "inventoryItemToVerify": "raw_iron",
                "targetCount": 2,
                "target_count": 2,
                "successMode": "gain",
                "pureActionCommand": "!collectBlocks(\"iron_ore\", 1)",
                "pure_command": "!collectBlocks(\"iron_ore\", 1)",
                "numericalLabel": "2",
                "verifierLabel": "inventory raw_iron increased",
                "successCondition": "inventory raw_iron gained >= 2",
                "repeatCondition": "inventory progress increased but target is not reached",
                "repairCondition": "searchForBlock(\"iron_ore\") again, reposition, then retry collect x1",
                "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
                "normalizedVisualLabel": "collect iron ore",
                "visualFamilyKey": "collect:iron_ore",
                "displayQuantity": "x2",
                "currentCounter": null
              },
              "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 14,
              "nodeId": "agent:andy:unit:d0c6a19252fc",
              "label": "place here furnace",
              "originalLabel": "place here furnace",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!placeHere(\"furnace\")",
              "rawCommand": "!placeHere(\"furnace\")",
              "category": "interact",
              "executableCommands": [
                "!placeHere(\"furnace\")"
              ],
              "skills": [
                {
                  "command": "placeHere",
                  "args": [
                    "furnace"
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 15,
              "nodeId": "agent:andy:unit:d3c622e437ff",
              "label": "smelt item raw iron 2",
              "originalLabel": "smelt item raw iron 2",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!smeltItem(\"raw_iron\", 2)",
              "rawCommand": "!smeltItem(\"raw_iron\", 2)",
              "category": "system",
              "executableCommands": [
                "!smeltItem(\"raw_iron\", 2)"
              ],
              "skills": [
                {
                  "command": "smeltItem",
                  "args": [
                    "raw_iron",
                    2
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 16,
              "nodeId": "agent:andy:unit:72abdb0f5534",
              "label": "craft iron sword x1",
              "originalLabel": "craft iron sword x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 1 iron sword.",
              "rawCommand": "!craftRecipe(\"iron_sword\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"iron_sword\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "iron_sword",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated iron-sword task memory step; delivery logistics intentionally omitted.",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:task-iron-sword-v1",
            "agent:andy:unit:48acaa32aa3b",
            "agent:andy:unit:baad47443670",
            "agent:andy:unit:bd7c7474e149",
            "agent:andy:unit:4b6944cf0bf2",
            "agent:andy:unit:5f84250255ff",
            "agent:andy:unit:1a710462ac3d",
            "agent:andy:unit:db8d2165dc07",
            "agent:andy:unit:42decf3ba8a1",
            "agent:andy:unit:5fe10ea9e30e",
            "agent:andy:unit:e0621a26ae98",
            "agent:andy:unit:f257366aeba6",
            "agent:andy:unit:ab0398d2ac46",
            "agent:andy:unit:c6499d70c16f",
            "agent:andy:unit:d0c6a19252fc",
            "agent:andy:unit:d3c622e437ff",
            "agent:andy:unit:72abdb0f5534",
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1",
            "agent:andy:chain-node:crafting-node-failure-v1",
            "agent:andy:instruction:stm-retrieve-crafting-table-location-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:task-iron-sword-v1:failure",
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "edgeCount": 41,
          "hasFailureEdges": true
        },
        {
          "id": "task-water-bucket-v1",
          "instruction": "craft a water bucket",
          "instructionNodeId": "agent:andy:instruction:task-water-bucket-v1",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-04-04T19:16:52.021Z",
          "updatedAt": "2026-06-01T20:32:47.501Z",
          "replayCount": 13,
          "lastScore": null,
          "chainType": "task-memory",
          "stepCount": 18,
          "orderedNodeIds": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:unit:48acaa32aa3b",
            "agent:andy:unit:f275c077278c",
            "agent:andy:unit:4dcbba1314e9",
            "agent:andy:unit:4b6944cf0bf2",
            "agent:andy:unit:e51e58097e37",
            "agent:andy:unit:1a710462ac3d",
            "agent:andy:unit:db8d2165dc07",
            "agent:andy:unit:42decf3ba8a1",
            "agent:andy:unit:5fe10ea9e30e",
            "agent:andy:unit:e0621a26ae98",
            "agent:andy:unit:f257366aeba6",
            "agent:andy:unit:ab0398d2ac46",
            "agent:andy:unit:5e71ac8b9d2c",
            "agent:andy:unit:d0c6a19252fc",
            "agent:andy:unit:f23357081ce8",
            "agent:andy:unit:b67634719906",
            "agent:andy:unit:fdfba5c5685d",
            "agent:andy:unit:8cf0285f169b"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:unit:48acaa32aa3b",
              "label": "search oak log",
              "originalLabel": "search oak log",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Search for oak log within 511 blocks.",
              "rawCommand": "!searchForBlock(\"oak_log\", 511)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"oak_log\", 511)"
              ],
              "skills": [
                {
                  "command": "searchForBlock",
                  "args": [
                    "oak_log",
                    511
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 2,
              "nodeId": "agent:andy:unit:f275c077278c",
              "label": "collect oak log x4",
              "originalLabel": "collect oak log x4",
              "normalizedVisualLabel": "collect oak log",
              "displayQuantity": "x4",
              "detail": "Collect 4 oak log.",
              "rawCommand": "!collectBlocks(\"oak_log\", 4)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"oak_log\", 4)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "oak_log",
                    4
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": {
                "type": "collect",
                "item": "oak_log",
                "blockToBreak": "oak_log",
                "block_to_break": "oak_log",
                "verifyItem": "oak_log",
                "verify_item": "oak_log",
                "inventoryItemToVerify": "oak_log",
                "targetCount": 4,
                "target_count": 4,
                "successMode": "gain",
                "pureActionCommand": "!collectBlocks(\"oak_log\", 1)",
                "pure_command": "!collectBlocks(\"oak_log\", 1)",
                "numericalLabel": "4",
                "verifierLabel": "inventory oak_log increased",
                "successCondition": "inventory oak_log gained >= 4",
                "repeatCondition": "inventory progress increased but target is not reached",
                "repairCondition": "searchForBlock(\"oak_log\") again, reposition, then retry collect x1",
                "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
                "normalizedVisualLabel": "collect oak log",
                "visualFamilyKey": "collect:oak_log",
                "displayQuantity": "x4",
                "currentCounter": null
              },
              "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 3,
              "nodeId": "agent:andy:unit:4dcbba1314e9",
              "label": "craft oak planks x4",
              "originalLabel": "craft oak planks x4",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 4 oak planks.",
              "rawCommand": "!craftRecipe(\"oak_planks\", 4)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"oak_planks\", 4)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "oak_planks",
                    4
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 4,
              "nodeId": "agent:andy:unit:4b6944cf0bf2",
              "label": "craft crafting table x1",
              "originalLabel": "craft crafting table x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 1 crafting table.",
              "rawCommand": "!craftRecipe(\"crafting_table\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"crafting_table\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "crafting_table",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 5,
              "nodeId": "agent:andy:unit:e51e58097e37",
              "label": "craft stick x1",
              "originalLabel": "craft stick x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 1 stick.",
              "rawCommand": "!craftRecipe(\"stick\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"stick\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "stick",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 6,
              "nodeId": "agent:andy:unit:1a710462ac3d",
              "label": "craft wooden pickaxe x1",
              "originalLabel": "craft wooden pickaxe x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 1 wooden pickaxe.",
              "rawCommand": "!craftRecipe(\"wooden_pickaxe\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"wooden_pickaxe\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "wooden_pickaxe",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 7,
              "nodeId": "agent:andy:unit:db8d2165dc07",
              "label": "search stone",
              "originalLabel": "search stone",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Search for stone within 511 blocks.",
              "rawCommand": "!searchForBlock(\"stone\", 511)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"stone\", 511)"
              ],
              "skills": [
                {
                  "command": "searchForBlock",
                  "args": [
                    "stone",
                    511
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 8,
              "nodeId": "agent:andy:unit:42decf3ba8a1",
              "label": "collect stone x3",
              "originalLabel": "collect stone x3",
              "normalizedVisualLabel": "collect stone",
              "displayQuantity": "x3",
              "detail": "Collect 3 stone.",
              "rawCommand": "!collectBlocks(\"stone\", 3)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"stone\", 3)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "stone",
                    3
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": {
                "type": "collect",
                "item": "stone",
                "blockToBreak": "stone",
                "block_to_break": "stone",
                "verifyItem": "cobblestone",
                "verify_item": "cobblestone",
                "inventoryItemToVerify": "cobblestone",
                "targetCount": 3,
                "target_count": 3,
                "successMode": "gain",
                "pureActionCommand": "!collectBlocks(\"stone\", 1)",
                "pure_command": "!collectBlocks(\"stone\", 1)",
                "numericalLabel": "3",
                "verifierLabel": "inventory cobblestone increased",
                "successCondition": "inventory cobblestone gained >= 3",
                "repeatCondition": "inventory progress increased but target is not reached",
                "repairCondition": "searchForBlock(\"stone\") again, reposition, then retry collect x1",
                "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
                "normalizedVisualLabel": "collect stone",
                "visualFamilyKey": "collect:stone",
                "displayQuantity": "x3",
                "currentCounter": null
              },
              "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 9,
              "nodeId": "agent:andy:unit:5fe10ea9e30e",
              "label": "craft stone pickaxe x1",
              "originalLabel": "craft stone pickaxe x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 1 stone pickaxe.",
              "rawCommand": "!craftRecipe(\"stone_pickaxe\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"stone_pickaxe\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "stone_pickaxe",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 10,
              "nodeId": "agent:andy:unit:e0621a26ae98",
              "label": "collect stone x8",
              "originalLabel": "collect stone x8",
              "normalizedVisualLabel": "collect stone",
              "displayQuantity": "x8",
              "detail": "Collect 8 stone.",
              "rawCommand": "!collectBlocks(\"stone\", 8)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"stone\", 8)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "stone",
                    8
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": {
                "type": "collect",
                "item": "stone",
                "blockToBreak": "stone",
                "block_to_break": "stone",
                "verifyItem": "cobblestone",
                "verify_item": "cobblestone",
                "inventoryItemToVerify": "cobblestone",
                "targetCount": 8,
                "target_count": 8,
                "successMode": "gain",
                "pureActionCommand": "!collectBlocks(\"stone\", 1)",
                "pure_command": "!collectBlocks(\"stone\", 1)",
                "numericalLabel": "8",
                "verifierLabel": "inventory cobblestone increased",
                "successCondition": "inventory cobblestone gained >= 8",
                "repeatCondition": "inventory progress increased but target is not reached",
                "repairCondition": "searchForBlock(\"stone\") again, reposition, then retry collect x1",
                "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
                "normalizedVisualLabel": "collect stone",
                "visualFamilyKey": "collect:stone",
                "displayQuantity": "x8",
                "currentCounter": null
              },
              "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 11,
              "nodeId": "agent:andy:unit:f257366aeba6",
              "label": "craft furnace x1",
              "originalLabel": "craft furnace x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 1 furnace.",
              "rawCommand": "!craftRecipe(\"furnace\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"furnace\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "furnace",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 12,
              "nodeId": "agent:andy:unit:ab0398d2ac46",
              "label": "search iron ore",
              "originalLabel": "search iron ore",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Search for iron ore within 511 blocks.",
              "rawCommand": "!searchForBlock(\"iron_ore\", 511)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"iron_ore\", 511)"
              ],
              "skills": [
                {
                  "command": "searchForBlock",
                  "args": [
                    "iron_ore",
                    511
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 13,
              "nodeId": "agent:andy:unit:5e71ac8b9d2c",
              "label": "collect iron ore x3",
              "originalLabel": "collect iron ore x3",
              "normalizedVisualLabel": "collect iron ore",
              "displayQuantity": "x3",
              "detail": "Collect 3 iron ore.",
              "rawCommand": "!collectBlocks(\"iron_ore\", 3)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"iron_ore\", 3)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "iron_ore",
                    3
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": {
                "type": "collect",
                "item": "iron_ore",
                "blockToBreak": "iron_ore",
                "block_to_break": "iron_ore",
                "verifyItem": "raw_iron",
                "verify_item": "raw_iron",
                "inventoryItemToVerify": "raw_iron",
                "targetCount": 3,
                "target_count": 3,
                "successMode": "gain",
                "pureActionCommand": "!collectBlocks(\"iron_ore\", 1)",
                "pure_command": "!collectBlocks(\"iron_ore\", 1)",
                "numericalLabel": "3",
                "verifierLabel": "inventory raw_iron increased",
                "successCondition": "inventory raw_iron gained >= 3",
                "repeatCondition": "inventory progress increased but target is not reached",
                "repairCondition": "searchForBlock(\"iron_ore\") again, reposition, then retry collect x1",
                "failCondition": "max attempts, no-progress attempts, or repair attempts exceeded",
                "normalizedVisualLabel": "collect iron ore",
                "visualFamilyKey": "collect:iron_ore",
                "displayQuantity": "x3",
                "currentCounter": null
              },
              "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 14,
              "nodeId": "agent:andy:unit:d0c6a19252fc",
              "label": "place here furnace",
              "originalLabel": "place here furnace",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!placeHere(\"furnace\")",
              "rawCommand": "!placeHere(\"furnace\")",
              "category": "interact",
              "executableCommands": [
                "!placeHere(\"furnace\")"
              ],
              "skills": [
                {
                  "command": "placeHere",
                  "args": [
                    "furnace"
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 15,
              "nodeId": "agent:andy:unit:f23357081ce8",
              "label": "smelt item raw iron 3",
              "originalLabel": "smelt item raw iron 3",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!smeltItem(\"raw_iron\", 3)",
              "rawCommand": "!smeltItem(\"raw_iron\", 3)",
              "category": "system",
              "executableCommands": [
                "!smeltItem(\"raw_iron\", 3)"
              ],
              "skills": [
                {
                  "command": "smeltItem",
                  "args": [
                    "raw_iron",
                    3
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 16,
              "nodeId": "agent:andy:unit:b67634719906",
              "label": "craft bucket x1",
              "originalLabel": "craft bucket x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Craft 1 bucket.",
              "rawCommand": "!craftRecipe(\"bucket\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"bucket\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "bucket",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 17,
              "nodeId": "agent:andy:unit:fdfba5c5685d",
              "label": "search water",
              "originalLabel": "search water",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Search for water within 511 blocks.",
              "rawCommand": "!searchForBlock(\"water\", 511)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"water\", 511)"
              ],
              "skills": [
                {
                  "command": "searchForBlock",
                  "args": [
                    "water",
                    511
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
              "ok": true
            },
            {
              "index": 18,
              "nodeId": "agent:andy:unit:8cf0285f169b",
              "label": "use on bucket water",
              "originalLabel": "use on bucket water",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!useOn(\"bucket\", \"water\")",
              "rawCommand": "!useOn(\"bucket\", \"water\")",
              "category": "interact",
              "executableCommands": [
                "!useOn(\"bucket\", \"water\")"
              ],
              "skills": [
                {
                  "command": "useOn",
                  "args": [
                    "bucket",
                    "water"
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated water-bucket task memory step; delivery logistics intentionally omitted.",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:unit:48acaa32aa3b",
            "agent:andy:unit:f275c077278c",
            "agent:andy:unit:4dcbba1314e9",
            "agent:andy:unit:4b6944cf0bf2",
            "agent:andy:unit:e51e58097e37",
            "agent:andy:unit:1a710462ac3d",
            "agent:andy:unit:db8d2165dc07",
            "agent:andy:unit:42decf3ba8a1",
            "agent:andy:unit:5fe10ea9e30e",
            "agent:andy:unit:e0621a26ae98",
            "agent:andy:unit:f257366aeba6",
            "agent:andy:unit:ab0398d2ac46",
            "agent:andy:unit:5e71ac8b9d2c",
            "agent:andy:unit:d0c6a19252fc",
            "agent:andy:unit:f23357081ce8",
            "agent:andy:unit:b67634719906",
            "agent:andy:unit:fdfba5c5685d",
            "agent:andy:unit:8cf0285f169b",
            "agent:andy:chain-node:task-water-bucket-v1:failure",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1",
            "agent:andy:chain-node:crafting-node-failure-v1",
            "agent:andy:instruction:stm-retrieve-crafting-table-location-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:task-water-bucket-v1:failure",
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "edgeCount": 44,
          "hasFailureEdges": true
        },
        {
          "id": "task-flint-and-steel-v1",
          "instruction": "acquire flint and steel",
          "instructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-05-07T17:05:19.558Z",
          "updatedAt": "2026-06-02T22:21:47.276Z",
          "replayCount": 8,
          "lastScore": null,
          "chainType": "task-memory",
          "stepCount": 18,
          "orderedNodeIds": [
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:chain-node:task-flint-and-steel-v1:search_acacia_log",
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_acacia_log",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_acacia_planks",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_crafting_table",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_stick",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_wooden_pickaxe",
            "agent:andy:chain-node:task-flint-and-steel-v1:search_stone",
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_stone_for_tools",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_stone_pickaxe",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_furnace",
            "agent:andy:chain-node:task-flint-and-steel-v1:search_iron_ore",
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_iron_ore",
            "agent:andy:chain-node:task-flint-and-steel-v1:smelt_raw_iron",
            "agent:andy:chain-node:task-flint-and-steel-v1:instruction-ref:craft_stone_shovel:task_stone_shovel_v1",
            "agent:andy:chain-node:task-flint-and-steel-v1:search_gravel",
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_gravel_once",
            "agent:andy:chain-node:task-flint-and-steel-v1:flint_appeared",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_flint_and_steel"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:chain-node:task-flint-and-steel-v1:search_acacia_log",
              "label": "search acacia log",
              "originalLabel": "search acacia log",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "A usable acacia_log source block is found.",
              "rawCommand": "!searchForBlock(\"acacia_log\", 511)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"acacia_log\", 511)"
              ],
              "skills": [
                {
                  "command": "searchForBlock",
                  "args": [
                    "acacia_log",
                    511
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 2,
              "nodeId": "agent:andy:chain-node:task-flint-and-steel-v1:collect_acacia_log",
              "label": "collect acacia log x5",
              "originalLabel": "collect acacia log x5",
              "normalizedVisualLabel": "collect acacia log",
              "displayQuantity": "x5",
              "detail": "inventory acacia_log gained >= 5",
              "rawCommand": "!collectBlocks(\"acacia_log\", 5)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"acacia_log\", 5)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "acacia_log",
                    5
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": 5,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 3,
              "nodeId": "agent:andy:chain-node:task-flint-and-steel-v1:craft_acacia_planks",
              "label": "craft acacia planks x3",
              "originalLabel": "craft acacia planks x3",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "inventory acacia_planks increased by 3 or contains at least 3",
              "rawCommand": "!craftRecipe(\"acacia_planks\", 3)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"acacia_planks\", 3)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "acacia_planks",
                    3
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": "acacia_planks",
              "requiredQuantity": 3,
              "targetItem": "acacia_planks",
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 4,
              "nodeId": "agent:andy:chain-node:task-flint-and-steel-v1:craft_crafting_table",
              "label": "craft crafting table x1",
              "originalLabel": "craft crafting table x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "inventory crafting_table increased by 1 or contains at least 1",
              "rawCommand": "!craftRecipe(\"crafting_table\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"crafting_table\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "crafting_table",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": "crafting_table",
              "requiredQuantity": 1,
              "targetItem": "crafting_table",
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 5,
              "nodeId": "agent:andy:chain-node:task-flint-and-steel-v1:craft_stick",
              "label": "craft stick x1",
              "originalLabel": "craft stick x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "inventory stick increased by 1 or contains at least 1",
              "rawCommand": "!craftRecipe(\"stick\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"stick\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "stick",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": "stick",
              "requiredQuantity": 1,
              "targetItem": "stick",
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 6,
              "nodeId": "agent:andy:chain-node:task-flint-and-steel-v1:craft_wooden_pickaxe",
              "label": "craft wooden pickaxe x1",
              "originalLabel": "craft wooden pickaxe x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "inventory wooden_pickaxe increased by 1 or contains at least 1",
              "rawCommand": "!craftRecipe(\"wooden_pickaxe\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"wooden_pickaxe\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "wooden_pickaxe",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": "wooden_pickaxe",
              "requiredQuantity": 1,
              "targetItem": "wooden_pickaxe",
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 7,
              "nodeId": "agent:andy:chain-node:task-flint-and-steel-v1:search_stone",
              "label": "search stone",
              "originalLabel": "search stone",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "A usable stone source block is found.",
              "rawCommand": "!searchForBlock(\"stone\", 511)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"stone\", 511)"
              ],
              "skills": [
                {
                  "command": "searchForBlock",
                  "args": [
                    "stone",
                    511
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 8,
              "nodeId": "agent:andy:chain-node:task-flint-and-steel-v1:collect_stone_for_tools",
              "label": "collect stone x11",
              "originalLabel": "collect stone x11",
              "normalizedVisualLabel": "collect stone",
              "displayQuantity": "x11",
              "detail": "inventory cobblestone gained >= 11",
              "rawCommand": "!collectBlocks(\"stone\", 11)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"stone\", 11)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "stone",
                    11
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": 11,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 9,
              "nodeId": "agent:andy:chain-node:task-flint-and-steel-v1:craft_stone_pickaxe",
              "label": "craft stone pickaxe x1",
              "originalLabel": "craft stone pickaxe x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "inventory stone_pickaxe increased by 1 or contains at least 1",
              "rawCommand": "!craftRecipe(\"stone_pickaxe\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"stone_pickaxe\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "stone_pickaxe",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": "stone_pickaxe",
              "requiredQuantity": 1,
              "targetItem": "stone_pickaxe",
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 10,
              "nodeId": "agent:andy:chain-node:task-flint-and-steel-v1:craft_furnace",
              "label": "craft furnace x1",
              "originalLabel": "craft furnace x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "inventory furnace increased by 1 or contains at least 1",
              "rawCommand": "!craftRecipe(\"furnace\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"furnace\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "furnace",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": "furnace",
              "requiredQuantity": 1,
              "targetItem": "furnace",
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 11,
              "nodeId": "agent:andy:chain-node:task-flint-and-steel-v1:search_iron_ore",
              "label": "search iron ore",
              "originalLabel": "search iron ore",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "A usable iron_ore source block is found.",
              "rawCommand": "!searchForBlock(\"iron_ore\", 511)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"iron_ore\", 511)"
              ],
              "skills": [
                {
                  "command": "searchForBlock",
                  "args": [
                    "iron_ore",
                    511
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 12,
              "nodeId": "agent:andy:chain-node:task-flint-and-steel-v1:collect_iron_ore",
              "label": "collect iron ore x1",
              "originalLabel": "collect iron ore x1",
              "normalizedVisualLabel": "collect iron ore",
              "displayQuantity": "x1",
              "detail": "inventory raw_iron gained >= 1",
              "rawCommand": "!collectBlocks(\"iron_ore\", 1)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"iron_ore\", 1)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "iron_ore",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": 1,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 13,
              "nodeId": "agent:andy:chain-node:task-flint-and-steel-v1:smelt_raw_iron",
              "label": "smelt raw iron x1",
              "originalLabel": "smelt raw iron x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "inventory iron_ingot increased by 1 or contains at least 1",
              "rawCommand": "!smeltItem(\"raw_iron\", 1)",
              "category": "smelt",
              "executableCommands": [
                "!smeltItem(\"raw_iron\", 1)"
              ],
              "skills": [
                {
                  "command": "smeltItem",
                  "args": [
                    "raw_iron",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": "iron_ingot",
              "requiredQuantity": 1,
              "targetItem": "iron_ingot",
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 14,
              "nodeId": "agent:andy:chain-node:task-flint-and-steel-v1:instruction-ref:craft_stone_shovel:task_stone_shovel_v1",
              "label": "craft a stone shovel",
              "detail": "inventory contains stone_shovel; if missing, the craft a stone shovel chain succeeds and inventory is re-verified.",
              "rawCommand": "!runChain(\"craft a stone shovel\")",
              "category": "instruction",
              "executableCommands": [
                "!runChain(\"craft a stone shovel\")"
              ],
              "skills": [
                {
                  "command": "runChain",
                  "args": [
                    "craft a stone shovel"
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "feedback": "",
              "ok": true,
              "callsChain": "craft a stone shovel",
              "targetChainName": "craft a stone shovel",
              "targetInstructionNodeId": "agent:andy:instruction:task-stone-shovel-v1"
            },
            {
              "index": 15,
              "nodeId": "agent:andy:chain-node:task-flint-and-steel-v1:search_gravel",
              "label": "search gravel",
              "originalLabel": "search gravel",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "A usable gravel source block is found.",
              "rawCommand": "!searchForBlock(\"gravel\", 511)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"gravel\", 511)"
              ],
              "skills": [
                {
                  "command": "searchForBlock",
                  "args": [
                    "gravel",
                    511
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 16,
              "nodeId": "agent:andy:chain-node:task-flint-and-steel-v1:collect_gravel_once",
              "label": "collect gravel x1",
              "originalLabel": "collect gravel x1",
              "normalizedVisualLabel": "collect gravel",
              "displayQuantity": "x1",
              "detail": "one gravel-breaking attempt completed",
              "rawCommand": "!collectBlocks(\"gravel\", 1)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"gravel\", 1)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "gravel",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": 1,
              "targetItem": "flint",
              "maxAttempts": 40,
              "signalModeSupported": [
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 17,
              "nodeId": "agent:andy:chain-node:task-flint-and-steel-v1:flint_appeared",
              "label": "flint appeared?",
              "originalLabel": "flint appeared?",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "inventory flint >= 1",
              "rawCommand": "",
              "category": "verifier",
              "executableCommands": [],
              "skills": [
                {
                  "command": "flint_loop.verify_flint",
                  "args": []
                }
              ],
              "outputItem": "flint",
              "requiredQuantity": 1,
              "targetItem": "flint",
              "maxAttempts": 40,
              "signalModeSupported": [
                "P"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 18,
              "nodeId": "agent:andy:chain-node:task-flint-and-steel-v1:craft_flint_and_steel",
              "label": "craft flint and steel x1",
              "originalLabel": "craft flint and steel x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "inventory flint_and_steel increased by 1 or contains at least 1",
              "rawCommand": "!craftRecipe(\"flint_and_steel\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"flint_and_steel\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "flint_and_steel",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": "flint_and_steel",
              "requiredQuantity": 1,
              "targetItem": "flint_and_steel",
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:chain-node:task-flint-and-steel-v1:search_acacia_log",
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_acacia_log",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_acacia_planks",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_crafting_table",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_stick",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_wooden_pickaxe",
            "agent:andy:chain-node:task-flint-and-steel-v1:search_stone",
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_stone_for_tools",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_stone_pickaxe",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_furnace",
            "agent:andy:chain-node:task-flint-and-steel-v1:search_iron_ore",
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_iron_ore",
            "agent:andy:chain-node:task-flint-and-steel-v1:smelt_raw_iron",
            "agent:andy:chain-node:task-flint-and-steel-v1:instruction-ref:craft_stone_shovel:task_stone_shovel_v1",
            "agent:andy:chain-node:task-flint-and-steel-v1:search_gravel",
            "agent:andy:chain-node:task-flint-and-steel-v1:collect_gravel_once",
            "agent:andy:chain-node:task-flint-and-steel-v1:flint_appeared",
            "agent:andy:chain-node:task-flint-and-steel-v1:craft_flint_and_steel",
            "agent:andy:chain-node:task-flint-and-steel-v1:failure",
            "agent:andy:instruction:task-stone-shovel-v1",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:chain-node:crafting-node-failure-v1",
            "agent:andy:instruction:stm-retrieve-crafting-table-location-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:task-flint-and-steel-v1:failure",
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "edgeCount": 44,
          "hasFailureEdges": true
        },
        {
          "id": "goal-build-nether-portal-from-lava-pool",
          "instruction": "GOAL build_nether_portal_from_lava_pool",
          "instructionNodeId": "agent:andy:instruction:goal-build-nether-portal-from-lava-pool",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-05-12T20:59:19.343Z",
          "updatedAt": "2026-06-02T22:21:47.276Z",
          "replayCount": 8,
          "lastScore": null,
          "chainType": "task-memory",
          "stepCount": 4,
          "orderedNodeIds": [
            "agent:andy:instruction:goal-build-nether-portal-from-lava-pool",
            "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:instruction-ref:find_portal_lava_anchor:goal_find_portal_lava_anchor_v1",
            "agent:andy:unit:87d60130ab1f",
            "agent:andy:unit:2d67dcbedd53",
            "agent:andy:unit:97a121de02f4"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:instruction-ref:find_portal_lava_anchor:goal_find_portal_lava_anchor_v1",
              "label": "find portal lava anchor",
              "originalLabel": "find portal lava anchor",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Run instruction chain find portal lava anchor.",
              "rawCommand": "!runChain(\"find portal lava anchor\")",
              "category": "subchain",
              "executableCommands": [
                "!runChain(\"find portal lava anchor\")"
              ],
              "skills": [
                {
                  "command": "runChain",
                  "args": [
                    "find portal lava anchor"
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "feedback": "Curated seed step from the lava-pool Nether portal casting goal.",
              "ok": true,
              "callsChain": "find portal lava anchor",
              "targetChainName": "find portal lava anchor",
              "targetInstructionNodeId": "agent:andy:instruction:goal-find-portal-lava-anchor-v1"
            },
            {
              "index": 2,
              "nodeId": "agent:andy:unit:87d60130ab1f",
              "label": "generate rotated portal log",
              "originalLabel": "generate rotated portal log",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Generate tempreplay.txt from portal template.txt using the stored lava-pool anchor.",
              "rawCommand": "!rotatifyPortalLogFromAnchor(\"portal_template.txt\", \"tempreplay.txt\")",
              "category": "system",
              "executableCommands": [
                "!rotatifyPortalLogFromAnchor(\"portal_template.txt\", \"tempreplay.txt\")"
              ],
              "skills": [
                {
                  "command": "rotatifyPortalLogFromAnchor",
                  "args": [
                    "portal_template.txt",
                    "tempreplay.txt"
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated seed step from the lava-pool Nether portal casting goal.",
              "ok": true
            },
            {
              "index": 3,
              "nodeId": "agent:andy:unit:2d67dcbedd53",
              "label": "replay portal log",
              "originalLabel": "replay portal log",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Replay ACTION log tempreplay.txt.",
              "rawCommand": "!replayLog(\"tempreplay.txt\")",
              "category": "system",
              "executableCommands": [
                "!replayLog(\"tempreplay.txt\")"
              ],
              "skills": [
                {
                  "command": "replayLog",
                  "args": [
                    "tempreplay.txt"
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated seed step from the lava-pool Nether portal casting goal.",
              "ok": true
            },
            {
              "index": 4,
              "nodeId": "agent:andy:unit:97a121de02f4",
              "label": "verify nether portal",
              "originalLabel": "verify nether portal",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Verify that a nether_portal block exists near the stored lava-pool anchor.",
              "rawCommand": "!verifyNetherPortalNearAnchor()",
              "category": "system",
              "executableCommands": [
                "!verifyNetherPortalNearAnchor()"
              ],
              "skills": [
                {
                  "command": "verifyNetherPortalNearAnchor",
                  "args": [],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "macro": null,
              "feedback": "Curated seed step from the lava-pool Nether portal casting goal.",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:goal-build-nether-portal-from-lava-pool",
            "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:instruction-ref:find_portal_lava_anchor:goal_find_portal_lava_anchor_v1",
            "agent:andy:unit:87d60130ab1f",
            "agent:andy:unit:2d67dcbedd53",
            "agent:andy:unit:97a121de02f4",
            "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure",
            "agent:andy:instruction:goal-find-portal-lava-anchor-v1",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:goal-build-nether-portal-from-lava-pool:failure"
          ],
          "edgeCount": 13,
          "hasFailureEdges": true
        },
        {
          "id": "goal-find-portal-lava-anchor-v1",
          "instruction": "find portal lava anchor",
          "instructionNodeId": "agent:andy:instruction:goal-find-portal-lava-anchor-v1",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-05-13T20:16:02.341Z",
          "updatedAt": "2026-06-02T22:21:47.275Z",
          "replayCount": 11,
          "lastScore": null,
          "chainType": "task-memory",
          "stepCount": 14,
          "orderedNodeIds": [
            "agent:andy:instruction:goal-find-portal-lava-anchor-v1",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:move_search_again",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:verify_lava_pool",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:go_to_nearest_safe_block",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:locate_the_anchor",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_lava_surface_block",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:flood_fill_lava_pool_map",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:identify_edge_lava",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_4_consecutive_edge_lava_blocks",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_anchor_direction",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_helper_direction",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:choose_pin_lava",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:map_anchor_direction_to_rot",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:store_portal_anchor_output"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
              "label": "search lava",
              "originalLabel": "search lava",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "An unignored surface source lava coordinate with air above is found and stored as lava_pool_candidate.",
              "rawCommand": "!searchForBlock(\"lava\", 511)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"lava\", 511)"
              ],
              "skills": [
                {
                  "command": "searchForBlock",
                  "args": [
                    "lava",
                    511
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 2,
              "nodeId": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:move_search_again",
              "label": "move/search again",
              "originalLabel": "move/search again",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Andy moves roughly 100 blocks away to search a new area.",
              "rawCommand": "!moveAway(100)",
              "category": "movement",
              "executableCommands": [
                "!moveAway(100)"
              ],
              "skills": [
                {
                  "command": "moveAway",
                  "args": [
                    100
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 3,
              "nodeId": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:verify_lava_pool",
              "label": "verify lava pool",
              "originalLabel": "verify lava pool",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Connected same-Y lava flood fill has at least 4 blocks and yields a valid 4-edge-lava anchor line.",
              "rawCommand": "",
              "category": "verifier",
              "executableCommands": [],
              "skills": [
                {
                  "command": "lava_anchor.verify_lava_pool",
                  "args": []
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 4,
              "nodeId": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:go_to_nearest_safe_block",
              "label": "go to nearest safe block",
              "originalLabel": "go to nearest safe block",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "A nearby solid support with air for feet/head is found and reached.",
              "rawCommand": "",
              "category": "movement",
              "executableCommands": [],
              "skills": [
                {
                  "command": "lava_anchor.go_to_nearest_safe_block",
                  "args": []
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 5,
              "nodeId": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:locate_the_anchor",
              "label": "locate the anchor",
              "originalLabel": "locate the anchor",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "All anchor-location child nodes complete successfully.",
              "rawCommand": "",
              "category": "instruction",
              "executableCommands": [],
              "skills": [],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 6,
              "nodeId": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_lava_surface_block",
              "label": "find lava surface block",
              "originalLabel": "find lava surface block",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "A connected source lava block with air above is found.",
              "rawCommand": "",
              "category": "spatial-analysis",
              "executableCommands": [],
              "skills": [
                {
                  "command": "lava_anchor.find_lava_surface_block",
                  "args": []
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 7,
              "nodeId": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:flood_fill_lava_pool_map",
              "label": "flood-fill lava pool map",
              "originalLabel": "flood-fill lava pool map",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Virus spread maps connected same-elevation source lava blocks.",
              "rawCommand": "",
              "category": "spatial-analysis",
              "executableCommands": [],
              "skills": [
                {
                  "command": "lava_anchor.flood_fill_lava_pool_map",
                  "args": []
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 8,
              "nodeId": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:identify_edge_lava",
              "label": "identify edge lava",
              "originalLabel": "identify edge lava",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "At least one pool lava block has a horizontal non-lava neighbor.",
              "rawCommand": "",
              "category": "spatial-analysis",
              "executableCommands": [],
              "skills": [
                {
                  "command": "lava_anchor.identify_edge_lava",
                  "args": []
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 9,
              "nodeId": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_4_consecutive_edge_lava_blocks",
              "label": "find 4 consecutive edge lava blocks",
              "originalLabel": "find 4 consecutive edge lava blocks",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Four consecutive edge lava blocks are found in a straight X/Z line.",
              "rawCommand": "",
              "category": "spatial-analysis",
              "executableCommands": [],
              "skills": [
                {
                  "command": "lava_anchor.find_4_consecutive_edge_lava_blocks",
                  "args": []
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 10,
              "nodeId": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_anchor_direction",
              "label": "compute anchor direction",
              "originalLabel": "compute anchor direction",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "The outside solid/non-lava direction is computed from edge side.",
              "rawCommand": "",
              "category": "spatial-analysis",
              "executableCommands": [],
              "skills": [
                {
                  "command": "lava_anchor.compute_anchor_direction",
                  "args": []
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 11,
              "nodeId": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_helper_direction",
              "label": "compute helper direction",
              "originalLabel": "compute helper direction",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "anchor_direction is rotated +90 degrees horizontally.",
              "rawCommand": "",
              "category": "spatial-analysis",
              "executableCommands": [],
              "skills": [
                {
                  "command": "lava_anchor.compute_helper_direction",
                  "args": []
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 12,
              "nodeId": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:choose_pin_lava",
              "label": "choose pin lava",
              "originalLabel": "choose pin lava",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "The third lava block along helper direction is selected as pin.",
              "rawCommand": "",
              "category": "coordinate-extract",
              "executableCommands": [],
              "skills": [
                {
                  "command": "lava_anchor.choose_pin_lava",
                  "args": []
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 13,
              "nodeId": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:map_anchor_direction_to_rot",
              "label": "map anchor direction to rot",
              "originalLabel": "map anchor direction to rot",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "anchor_direction maps to rot 0|90|180|270.",
              "rawCommand": "",
              "category": "coordinate-extract",
              "executableCommands": [],
              "skills": [
                {
                  "command": "lava_anchor.map_anchor_direction_to_rot",
                  "args": []
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 14,
              "nodeId": "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:store_portal_anchor_output",
              "label": "store portal anchor output",
              "originalLabel": "store portal anchor output",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "portal_anchor_pin and portal_anchor_rot are stored in chain context.",
              "rawCommand": "",
              "category": "state-output",
              "executableCommands": [],
              "skills": [
                {
                  "command": "lava_anchor.store_portal_anchor_output",
                  "args": []
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:goal-find-portal-lava-anchor-v1",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:search_lava",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:move_search_again",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:verify_lava_pool",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:go_to_nearest_safe_block",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:locate_the_anchor",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_lava_surface_block",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:flood_fill_lava_pool_map",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:identify_edge_lava",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:find_4_consecutive_edge_lava_blocks",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_anchor_direction",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:compute_helper_direction",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:choose_pin_lava",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:map_anchor_direction_to_rot",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:store_portal_anchor_output",
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:goal-find-portal-lava-anchor-v1:failure"
          ],
          "edgeCount": 32,
          "hasFailureEdges": true
        },
        {
          "id": "goal-construct-nether-portal-v1",
          "instruction": "construct nether portal",
          "instructionNodeId": "agent:andy:instruction:goal-construct-nether-portal-v1",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-05-14T21:26:56.303Z",
          "updatedAt": "2026-06-02T22:21:47.277Z",
          "replayCount": 7,
          "lastScore": null,
          "chainType": "task-memory",
          "stepCount": 4,
          "orderedNodeIds": [
            "agent:andy:instruction:goal-construct-nether-portal-v1",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:craft_water_bucket:task_water_bucket_v1",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:acquire_flint_and_steel:task_flint_and_steel_v1",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:collect_dirt_scaffold",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:build_nether_portal_from_lava_pool:goal_build_nether_portal_from_lava_pool"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:craft_water_bucket:task_water_bucket_v1",
              "label": "craft a water bucket",
              "detail": "the craft a water bucket instruction chain P-signal is satisfied, or that chain completes successfully.",
              "rawCommand": "!runChain(\"craft a water bucket\")",
              "category": "instruction",
              "executableCommands": [
                "!runChain(\"craft a water bucket\")"
              ],
              "skills": [
                {
                  "command": "runChain",
                  "args": [
                    "craft a water bucket"
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "feedback": "",
              "ok": true,
              "callsChain": "craft a water bucket",
              "targetChainName": "craft a water bucket",
              "targetInstructionNodeId": "agent:andy:instruction:task-water-bucket-v1"
            },
            {
              "index": 2,
              "nodeId": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:acquire_flint_and_steel:task_flint_and_steel_v1",
              "label": "acquire flint and steel",
              "detail": "inventory contains flint_and_steel; if missing, the acquire flint and steel chain succeeds and inventory is re-verified.",
              "rawCommand": "!runChain(\"acquire flint and steel\")",
              "category": "verifier",
              "executableCommands": [
                "!runChain(\"acquire flint and steel\")"
              ],
              "skills": [
                {
                  "command": "runChain",
                  "args": [
                    "acquire flint and steel"
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "feedback": "",
              "ok": true,
              "callsChain": "acquire flint and steel",
              "targetChainName": "acquire flint and steel",
              "targetInstructionNodeId": "agent:andy:instruction:task-flint-and-steel-v1"
            },
            {
              "index": 3,
              "nodeId": "agent:andy:chain-node:goal-construct-nether-portal-v1:collect_dirt_scaffold",
              "label": "collect dirt x20",
              "originalLabel": "collect dirt x20",
              "normalizedVisualLabel": "collect dirt",
              "displayQuantity": "x20",
              "detail": "inventory dirt >= 20 for portal replay scaffold/support blocks.",
              "rawCommand": "!collectBlocks(\"dirt\", 20)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"dirt\", 20)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "dirt",
                    20
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": "dirt",
              "requiredQuantity": 20,
              "targetItem": "dirt",
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 4,
              "nodeId": "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:build_nether_portal_from_lava_pool:goal_build_nether_portal_from_lava_pool",
              "label": "build nether portal from lava pool",
              "detail": "existing lava-pool Nether portal chain succeeds, including nether_portal verification near the final frame.",
              "rawCommand": "!runChain(\"GOAL build_nether_portal_from_lava_pool\")",
              "category": "instruction",
              "executableCommands": [
                "!runChain(\"GOAL build_nether_portal_from_lava_pool\")"
              ],
              "skills": [
                {
                  "command": "runChain",
                  "args": [
                    "GOAL build_nether_portal_from_lava_pool"
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "feedback": "",
              "ok": true,
              "callsChain": "GOAL build_nether_portal_from_lava_pool",
              "targetChainName": "GOAL build_nether_portal_from_lava_pool",
              "targetInstructionNodeId": "agent:andy:instruction:goal-build-nether-portal-from-lava-pool"
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:goal-construct-nether-portal-v1",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:craft_water_bucket:task_water_bucket_v1",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:acquire_flint_and_steel:task_flint_and_steel_v1",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:collect_dirt_scaffold",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:instruction-ref:build_nether_portal_from_lava_pool:goal_build_nether_portal_from_lava_pool",
            "agent:andy:chain-node:goal-construct-nether-portal-v1:failure",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:goal-build-nether-portal-from-lava-pool",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:goal-construct-nether-portal-v1:failure"
          ],
          "edgeCount": 15,
          "hasFailureEdges": true
        },
        {
          "id": "task-stone-shovel-v1",
          "instruction": "craft a stone shovel",
          "instructionNodeId": "agent:andy:instruction:task-stone-shovel-v1",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-05-18T19:11:24.996Z",
          "updatedAt": "2026-06-02T22:21:47.276Z",
          "replayCount": 6,
          "lastScore": null,
          "chainType": "task-memory",
          "stepCount": 9,
          "orderedNodeIds": [
            "agent:andy:instruction:task-stone-shovel-v1",
            "agent:andy:chain-node:task-stone-shovel-v1:search_acacia_log",
            "agent:andy:chain-node:task-stone-shovel-v1:collect_acacia_log",
            "agent:andy:chain-node:task-stone-shovel-v1:craft_acacia_planks",
            "agent:andy:chain-node:task-stone-shovel-v1:craft_crafting_table",
            "agent:andy:chain-node:task-stone-shovel-v1:craft_stick",
            "agent:andy:chain-node:task-stone-shovel-v1:craft_wooden_pickaxe",
            "agent:andy:chain-node:task-stone-shovel-v1:search_stone",
            "agent:andy:chain-node:task-stone-shovel-v1:collect_stone_for_tools",
            "agent:andy:chain-node:task-stone-shovel-v1:craft_stone_shovel"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:chain-node:task-stone-shovel-v1:search_acacia_log",
              "label": "search acacia log",
              "originalLabel": "search acacia log",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "A usable acacia_log source block is found.",
              "rawCommand": "!searchForBlock(\"acacia_log\", 511)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"acacia_log\", 511)"
              ],
              "skills": [
                {
                  "command": "searchForBlock",
                  "args": [
                    "acacia_log",
                    511
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 2,
              "nodeId": "agent:andy:chain-node:task-stone-shovel-v1:collect_acacia_log",
              "label": "collect acacia log x3",
              "originalLabel": "collect acacia log x3",
              "normalizedVisualLabel": "collect acacia log",
              "displayQuantity": "x3",
              "detail": "inventory acacia_log gained >= 3",
              "rawCommand": "!collectBlocks(\"acacia_log\", 3)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"acacia_log\", 3)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "acacia_log",
                    3
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": 3,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 3,
              "nodeId": "agent:andy:chain-node:task-stone-shovel-v1:craft_acacia_planks",
              "label": "craft acacia planks x3",
              "originalLabel": "craft acacia planks x3",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "inventory acacia_planks increased by 3 or contains at least 3",
              "rawCommand": "!craftRecipe(\"acacia_planks\", 3)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"acacia_planks\", 3)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "acacia_planks",
                    3
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": "acacia_planks",
              "requiredQuantity": 3,
              "targetItem": "acacia_planks",
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 4,
              "nodeId": "agent:andy:chain-node:task-stone-shovel-v1:craft_crafting_table",
              "label": "craft crafting table x1",
              "originalLabel": "craft crafting table x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "inventory crafting_table increased by 1 or contains at least 1",
              "rawCommand": "!craftRecipe(\"crafting_table\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"crafting_table\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "crafting_table",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": "crafting_table",
              "requiredQuantity": 1,
              "targetItem": "crafting_table",
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 5,
              "nodeId": "agent:andy:chain-node:task-stone-shovel-v1:craft_stick",
              "label": "craft stick x1",
              "originalLabel": "craft stick x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "inventory stick increased by 1 or contains at least 1",
              "rawCommand": "!craftRecipe(\"stick\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"stick\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "stick",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": "stick",
              "requiredQuantity": 1,
              "targetItem": "stick",
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 6,
              "nodeId": "agent:andy:chain-node:task-stone-shovel-v1:craft_wooden_pickaxe",
              "label": "craft wooden pickaxe x1",
              "originalLabel": "craft wooden pickaxe x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "inventory wooden_pickaxe increased by 1 or contains at least 1",
              "rawCommand": "!craftRecipe(\"wooden_pickaxe\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"wooden_pickaxe\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "wooden_pickaxe",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": "wooden_pickaxe",
              "requiredQuantity": 1,
              "targetItem": "wooden_pickaxe",
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 7,
              "nodeId": "agent:andy:chain-node:task-stone-shovel-v1:search_stone",
              "label": "search stone",
              "originalLabel": "search stone",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "A usable stone source block is found.",
              "rawCommand": "!searchForBlock(\"stone\", 511)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"stone\", 511)"
              ],
              "skills": [
                {
                  "command": "searchForBlock",
                  "args": [
                    "stone",
                    511
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 8,
              "nodeId": "agent:andy:chain-node:task-stone-shovel-v1:collect_stone_for_tools",
              "label": "collect stone x1",
              "originalLabel": "collect stone x1",
              "normalizedVisualLabel": "collect stone",
              "displayQuantity": "x1",
              "detail": "inventory cobblestone gained >= 1",
              "rawCommand": "!collectBlocks(\"stone\", 1)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"stone\", 1)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "stone",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": 1,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 9,
              "nodeId": "agent:andy:chain-node:task-stone-shovel-v1:craft_stone_shovel",
              "label": "craft stone shovel x1",
              "originalLabel": "craft stone shovel x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "inventory stone_shovel increased by 1 or contains at least 1",
              "rawCommand": "!craftRecipe(\"stone_shovel\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"stone_shovel\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "stone_shovel",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": "stone_shovel",
              "requiredQuantity": 1,
              "targetItem": "stone_shovel",
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:task-stone-shovel-v1",
            "agent:andy:chain-node:task-stone-shovel-v1:search_acacia_log",
            "agent:andy:chain-node:task-stone-shovel-v1:collect_acacia_log",
            "agent:andy:chain-node:task-stone-shovel-v1:craft_acacia_planks",
            "agent:andy:chain-node:task-stone-shovel-v1:craft_crafting_table",
            "agent:andy:chain-node:task-stone-shovel-v1:craft_stick",
            "agent:andy:chain-node:task-stone-shovel-v1:craft_wooden_pickaxe",
            "agent:andy:chain-node:task-stone-shovel-v1:search_stone",
            "agent:andy:chain-node:task-stone-shovel-v1:collect_stone_for_tools",
            "agent:andy:chain-node:task-stone-shovel-v1:craft_stone_shovel",
            "agent:andy:chain-node:task-stone-shovel-v1:failure",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:chain-node:crafting-node-failure-v1",
            "agent:andy:instruction:stm-retrieve-crafting-table-location-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:task-stone-shovel-v1:failure",
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "edgeCount": 24,
          "hasFailureEdges": true
        },
        {
          "id": "task-crafting-table-v1",
          "instruction": "craft crafting table",
          "instructionNodeId": "agent:andy:instruction:task-crafting-table-v1",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-05-21T19:56:45.433Z",
          "updatedAt": "2026-06-02T22:21:47.276Z",
          "replayCount": 0,
          "lastScore": null,
          "chainType": "task-memory",
          "stepCount": 3,
          "orderedNodeIds": [
            "agent:andy:instruction:task-crafting-table-v1",
            "agent:andy:chain-node:task-crafting-table-v1:collect_oak_log",
            "agent:andy:chain-node:task-crafting-table-v1:craft_oak_planks",
            "agent:andy:chain-node:task-crafting-table-v1:craft_crafting_table"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:chain-node:task-crafting-table-v1:collect_oak_log",
              "label": "collect oak log x1",
              "originalLabel": "collect oak log x1",
              "normalizedVisualLabel": "collect oak log",
              "displayQuantity": "x1",
              "detail": "inventory oak_log gained >= 1 or inventory has a usable log",
              "rawCommand": "!collectBlocks(\"oak_log\", 1)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"oak_log\", 1)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "oak_log",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": "oak_log",
              "requiredQuantity": 1,
              "targetItem": "log",
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 2,
              "nodeId": "agent:andy:chain-node:task-crafting-table-v1:craft_oak_planks",
              "label": "craft oak planks x4",
              "originalLabel": "craft oak planks x4",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "inventory oak_planks >= 4 or inventory increased by 4; any compatible planks satisfy the generic plank requirement.",
              "rawCommand": "!craftRecipe(\"oak_planks\", 4)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"oak_planks\", 4)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "oak_planks",
                    4
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": "oak_planks",
              "requiredQuantity": 4,
              "targetItem": "planks",
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            },
            {
              "index": 3,
              "nodeId": "agent:andy:chain-node:task-crafting-table-v1:craft_crafting_table",
              "label": "craft crafting table x1",
              "originalLabel": "craft crafting table x1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "inventory crafting_table >= 1",
              "rawCommand": "!craftRecipe(\"crafting_table\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"crafting_table\", 1)"
              ],
              "skills": [
                {
                  "command": "craftRecipe",
                  "args": [
                    "crafting_table",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": "crafting_table",
              "requiredQuantity": 1,
              "targetItem": "crafting_table",
              "maxAttempts": null,
              "signalModeSupported": [
                "P",
                "S"
              ],
              "feedback": "",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:task-crafting-table-v1",
            "agent:andy:chain-node:task-crafting-table-v1:collect_oak_log",
            "agent:andy:chain-node:task-crafting-table-v1:craft_oak_planks",
            "agent:andy:chain-node:task-crafting-table-v1:craft_crafting_table",
            "agent:andy:chain-node:task-crafting-table-v1:failure",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:task-crafting-table-v1:failure"
          ],
          "edgeCount": 10,
          "hasFailureEdges": true
        },
        {
          "id": "stm-retrieve-crafting-table-location-v1",
          "instruction": "retrieve crafting table location",
          "instructionNodeId": "agent:andy:instruction:stm-retrieve-crafting-table-location-v1",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-05-31T21:37:20.023Z",
          "updatedAt": "2026-06-01T17:54:02.790Z",
          "replayCount": 0,
          "lastScore": null,
          "chainType": "task-memory",
          "stepCount": 8,
          "orderedNodeIds": [
            "agent:andy:instruction:stm-retrieve-crafting-table-location-v1",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:go_to_that_location",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:actual_short_term_memory",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:short_term_memory_usage",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:short_term_memory_efficiency_improver"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location",
              "label": "remember location",
              "originalLabel": "remember location",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Find the newest placed crafting_table coordinate that has not later been broken.",
              "rawCommand": "",
              "category": "short-term-memory-usage",
              "executableCommands": [],
              "skills": [
                {
                  "command": "short_term_memory_usage.find_placed_block_location(\"crafting_table\")",
                  "args": []
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 2,
              "nodeId": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:go_to_that_location",
              "label": "go to that location",
              "originalLabel": "go to that location",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Path to the crafting table coordinate returned by short-term memory usage.",
              "rawCommand": "!goToCoordinates($stm.crafting_table_coord.x, $stm.crafting_table_coord.y, $stm.crafting_table_coord.z, 1)",
              "category": "movement",
              "executableCommands": [
                "!goToCoordinates($stm.crafting_table_coord.x, $stm.crafting_table_coord.y, $stm.crafting_table_coord.z, 1)"
              ],
              "skills": [
                {
                  "command": "goToCoordinates",
                  "args": [
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 3,
              "nodeId": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:actual_short_term_memory",
              "label": "actual short term memory",
              "originalLabel": "actual short term memory",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Session-scoped ACTION lines under bots/andy/short-term-memory/*.txt.",
              "rawCommand": "",
              "category": "actual-short-term-memory",
              "executableCommands": [],
              "skills": [],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 4,
              "nodeId": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:short_term_memory_usage",
              "label": "short term memory usage",
              "originalLabel": "short term memory usage",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Runtime functions that read actual short-term memory and return useful coordinates to failure repair chains.",
              "rawCommand": "",
              "category": "short-term-memory-usage",
              "executableCommands": [],
              "skills": [],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 5,
              "nodeId": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:short_term_memory_efficiency_improver",
              "label": "short term memory efficiency improver",
              "originalLabel": "short term memory efficiency improver",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Reserved for future logic that removes unnecessary session memory or improves lookup algorithms.",
              "rawCommand": "",
              "category": "short-term-memory-efficiency-improver",
              "executableCommands": [],
              "skills": [],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 6,
              "nodeId": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:actual_short_term_memory",
              "label": "actual short term memory",
              "originalLabel": "actual short term memory",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Session-scoped ACTION lines under bots/andy/short-term-memory/*.txt.",
              "rawCommand": "",
              "category": "actual-short-term-memory",
              "executableCommands": [],
              "skills": [],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 7,
              "nodeId": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:short_term_memory_usage",
              "label": "short term memory usage",
              "originalLabel": "short term memory usage",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Runtime functions that read actual short-term memory and return useful coordinates to failure repair chains.",
              "rawCommand": "",
              "category": "short-term-memory-usage",
              "executableCommands": [],
              "skills": [],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 8,
              "nodeId": "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:short_term_memory_efficiency_improver",
              "label": "short term memory efficiency improver",
              "originalLabel": "short term memory efficiency improver",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Reserved for future logic that removes unnecessary session memory or improves lookup algorithms.",
              "rawCommand": "",
              "category": "short-term-memory-efficiency-improver",
              "executableCommands": [],
              "skills": [],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:stm-retrieve-crafting-table-location-v1",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:remember_location",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:go_to_that_location",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:actual_short_term_memory",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:short_term_memory_usage",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:short_term_memory_efficiency_improver",
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1",
            "agent:andy:system:actual-short-term-memory-v1",
            "agent:andy:system:short-term-memory-usage-v1",
            "agent:andy:chain-node:crafting-node-failure-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:stm-retrieve-crafting-table-location-v1:failure"
          ],
          "edgeCount": 16,
          "hasFailureEdges": true
        },
        {
          "id": "latest-session-4780f929b0fe",
          "instruction": "latest session",
          "instructionNodeId": "agent:andy:instruction:latest-session-4780f929b0fe",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-05-31T22:12:51.061Z",
          "updatedAt": "2026-05-31T22:12:51.061Z",
          "replayCount": 0,
          "lastScore": null,
          "chainType": "task-memory",
          "stepCount": 1,
          "orderedNodeIds": [
            "agent:andy:instruction:latest-session-4780f929b0fe",
            "agent:andy:chain-node:latest-session-4780f929b0fe:stop"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:chain-node:latest-session-4780f929b0fe:stop",
              "label": "!stop",
              "originalLabel": "!stop",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!stop",
              "rawCommand": "!stop",
              "category": "system",
              "executableCommands": [
                "!stop"
              ],
              "skills": [
                {
                  "command": "stop",
                  "args": [],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:latest-session-4780f929b0fe",
            "agent:andy:chain-node:latest-session-4780f929b0fe:stop",
            "agent:andy:chain-node:latest-session-4780f929b0fe:failure",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:latest-session-4780f929b0fe:failure"
          ],
          "edgeCount": 6,
          "hasFailureEdges": true
        },
        {
          "id": "latest-session-f529d174aee2",
          "instruction": "latest session",
          "instructionNodeId": "agent:andy:instruction:latest-session-f529d174aee2",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-05-31T22:46:08.225Z",
          "updatedAt": "2026-05-31T22:46:08.225Z",
          "replayCount": 0,
          "lastScore": null,
          "chainType": "task-memory",
          "stepCount": 4,
          "orderedNodeIds": [
            "agent:andy:instruction:latest-session-f529d174aee2",
            "agent:andy:chain-node:latest-session-f529d174aee2:go_to_remembered_place_last_death_position",
            "agent:andy:chain-node:latest-session-f529d174aee2:stats",
            "agent:andy:chain-node:latest-session-f529d174aee2:attack_creeper",
            "agent:andy:chain-node:latest-session-f529d174aee2:gotosurface"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:chain-node:latest-session-f529d174aee2:go_to_remembered_place_last_death_position",
              "label": "go to remembered place last death position",
              "originalLabel": "go to remembered place last death position",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!goToRememberedPlace(\"last_death_position\")",
              "rawCommand": "!goToRememberedPlace(\"last_death_position\")",
              "category": "movement",
              "executableCommands": [
                "!goToRememberedPlace(\"last_death_position\")"
              ],
              "skills": [
                {
                  "command": "goToRememberedPlace",
                  "args": [
                    "last_death_position"
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 2,
              "nodeId": "agent:andy:chain-node:latest-session-f529d174aee2:stats",
              "label": "!stats",
              "originalLabel": "!stats",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!stats",
              "rawCommand": "!stats",
              "category": "system",
              "executableCommands": [
                "!stats"
              ],
              "skills": [
                {
                  "command": "stats",
                  "args": [],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 3,
              "nodeId": "agent:andy:chain-node:latest-session-f529d174aee2:attack_creeper",
              "label": "attack creeper",
              "originalLabel": "attack creeper",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!attack(\"creeper\")",
              "rawCommand": "!attack(\"creeper\")",
              "category": "system",
              "executableCommands": [
                "!attack(\"creeper\")"
              ],
              "skills": [
                {
                  "command": "attack",
                  "args": [
                    "creeper"
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 4,
              "nodeId": "agent:andy:chain-node:latest-session-f529d174aee2:gotosurface",
              "label": "!goToSurface",
              "originalLabel": "!goToSurface",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!goToSurface",
              "rawCommand": "!goToSurface",
              "category": "system",
              "executableCommands": [
                "!goToSurface"
              ],
              "skills": [
                {
                  "command": "goToSurface",
                  "args": [],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:latest-session-f529d174aee2",
            "agent:andy:chain-node:latest-session-f529d174aee2:go_to_remembered_place_last_death_position",
            "agent:andy:chain-node:latest-session-f529d174aee2:stats",
            "agent:andy:chain-node:latest-session-f529d174aee2:attack_creeper",
            "agent:andy:chain-node:latest-session-f529d174aee2:gotosurface",
            "agent:andy:chain-node:latest-session-f529d174aee2:failure",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:latest-session-f529d174aee2:failure"
          ],
          "edgeCount": 12,
          "hasFailureEdges": true
        },
        {
          "id": "latest-session-71e1d30d9a3e",
          "instruction": "pick up the water",
          "instructionNodeId": "agent:andy:instruction:latest-session-71e1d30d9a3e",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-05-31T22:56:07.320Z",
          "updatedAt": "2026-05-31T23:44:37.755Z",
          "replayCount": 2,
          "lastScore": 3,
          "chainType": "task-memory",
          "stepCount": 1,
          "orderedNodeIds": [
            "agent:andy:instruction:latest-session-71e1d30d9a3e",
            "agent:andy:chain-node:latest-session-71e1d30d9a3e:collect_water_x1"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:chain-node:latest-session-71e1d30d9a3e:collect_water_x1",
              "label": "collect water x1",
              "originalLabel": "collect water x1",
              "normalizedVisualLabel": "collect water",
              "displayQuantity": "x1",
              "detail": "Collect 1 water.",
              "rawCommand": "!collectBlocks(\"water\", 1)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"water\", 1)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "water",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:latest-session-71e1d30d9a3e",
            "agent:andy:chain-node:latest-session-71e1d30d9a3e:collect_water_x1",
            "agent:andy:chain-node:latest-session-71e1d30d9a3e:failure",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:latest-session-71e1d30d9a3e:failure"
          ],
          "edgeCount": 6,
          "hasFailureEdges": true
        },
        {
          "id": "latest-session-b8e712707bfa",
          "instruction": "latest session",
          "instructionNodeId": "agent:andy:instruction:latest-session-b8e712707bfa",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-05-31T23:20:26.776Z",
          "updatedAt": "2026-05-31T23:20:26.776Z",
          "replayCount": 0,
          "lastScore": null,
          "chainType": "task-memory",
          "stepCount": 4,
          "orderedNodeIds": [
            "agent:andy:instruction:latest-session-b8e712707bfa",
            "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147",
            "agent:andy:chain-node:latest-session-b8e712707bfa:search_water",
            "agent:andy:chain-node:latest-session-b8e712707bfa:move_away_1",
            "agent:andy:chain-node:latest-session-b8e712707bfa:stop"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147",
              "label": "look at position 121 64 147",
              "originalLabel": "look at position 121 64 147",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!lookAtPosition(121, 64, 147)",
              "rawCommand": "!lookAtPosition(121, 64, 147)",
              "category": "system",
              "executableCommands": [
                "!lookAtPosition(121, 64, 147)"
              ],
              "skills": [
                {
                  "command": "lookAtPosition",
                  "args": [
                    121,
                    64,
                    147
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 2,
              "nodeId": "agent:andy:chain-node:latest-session-b8e712707bfa:search_water",
              "label": "search water",
              "originalLabel": "search water",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Search for water within 32 blocks.",
              "rawCommand": "!searchForBlock(\"water\", 32)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"water\", 32)"
              ],
              "skills": [
                {
                  "command": "searchForBlock",
                  "args": [
                    "water",
                    32
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 3,
              "nodeId": "agent:andy:chain-node:latest-session-b8e712707bfa:move_away_1",
              "label": "move away 1",
              "originalLabel": "move away 1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!moveAway(1)",
              "rawCommand": "!moveAway(1)",
              "category": "movement",
              "executableCommands": [
                "!moveAway(1)"
              ],
              "skills": [
                {
                  "command": "moveAway",
                  "args": [
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 4,
              "nodeId": "agent:andy:chain-node:latest-session-b8e712707bfa:stop",
              "label": "!stop",
              "originalLabel": "!stop",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!stop",
              "rawCommand": "!stop",
              "category": "system",
              "executableCommands": [
                "!stop"
              ],
              "skills": [
                {
                  "command": "stop",
                  "args": [],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:latest-session-b8e712707bfa",
            "agent:andy:chain-node:latest-session-b8e712707bfa:look_at_position_121_64_147",
            "agent:andy:chain-node:latest-session-b8e712707bfa:search_water",
            "agent:andy:chain-node:latest-session-b8e712707bfa:move_away_1",
            "agent:andy:chain-node:latest-session-b8e712707bfa:stop",
            "agent:andy:chain-node:latest-session-b8e712707bfa:failure",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:latest-session-b8e712707bfa:failure"
          ],
          "edgeCount": 12,
          "hasFailureEdges": true
        },
        {
          "id": "latest-session-454de0aaf9d8",
          "instruction": "Killed andy]",
          "instructionNodeId": "agent:andy:instruction:latest-session-454de0aaf9d8",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-05-31T23:23:30.710Z",
          "updatedAt": "2026-05-31T23:23:30.710Z",
          "replayCount": 0,
          "lastScore": null,
          "chainType": "task-memory",
          "stepCount": 2,
          "orderedNodeIds": [
            "agent:andy:instruction:latest-session-454de0aaf9d8",
            "agent:andy:chain-node:latest-session-454de0aaf9d8:go_to_remembered_place_last_death_position",
            "agent:andy:chain-node:latest-session-454de0aaf9d8:stop"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:chain-node:latest-session-454de0aaf9d8:go_to_remembered_place_last_death_position",
              "label": "go to remembered place last death position",
              "originalLabel": "go to remembered place last death position",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!goToRememberedPlace(\"last_death_position\")",
              "rawCommand": "!goToRememberedPlace(\"last_death_position\")",
              "category": "movement",
              "executableCommands": [
                "!goToRememberedPlace(\"last_death_position\")"
              ],
              "skills": [
                {
                  "command": "goToRememberedPlace",
                  "args": [
                    "last_death_position"
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 2,
              "nodeId": "agent:andy:chain-node:latest-session-454de0aaf9d8:stop",
              "label": "!stop",
              "originalLabel": "!stop",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!stop",
              "rawCommand": "!stop",
              "category": "system",
              "executableCommands": [
                "!stop"
              ],
              "skills": [
                {
                  "command": "stop",
                  "args": [],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:latest-session-454de0aaf9d8",
            "agent:andy:chain-node:latest-session-454de0aaf9d8:go_to_remembered_place_last_death_position",
            "agent:andy:chain-node:latest-session-454de0aaf9d8:stop",
            "agent:andy:chain-node:latest-session-454de0aaf9d8:failure",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:latest-session-454de0aaf9d8:failure"
          ],
          "edgeCount": 8,
          "hasFailureEdges": true
        },
        {
          "id": "latest-session-cb4f2c73f0c0",
          "instruction": "Removed 14 item(s) from player andy]",
          "instructionNodeId": "agent:andy:instruction:latest-session-cb4f2c73f0c0",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-05-31T23:36:38.019Z",
          "updatedAt": "2026-06-01T17:47:46.101Z",
          "replayCount": 1,
          "lastScore": 1,
          "chainType": "task-memory",
          "stepCount": 1,
          "orderedNodeIds": [
            "agent:andy:instruction:latest-session-cb4f2c73f0c0",
            "agent:andy:chain-node:latest-session-cb4f2c73f0c0:stop"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:chain-node:latest-session-cb4f2c73f0c0:stop",
              "label": "!stop",
              "originalLabel": "!stop",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!stop",
              "rawCommand": "!stop",
              "category": "system",
              "executableCommands": [
                "!stop"
              ],
              "skills": [
                {
                  "command": "stop",
                  "args": [],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:latest-session-cb4f2c73f0c0",
            "agent:andy:chain-node:latest-session-cb4f2c73f0c0:stop",
            "agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:latest-session-cb4f2c73f0c0:failure"
          ],
          "edgeCount": 6,
          "hasFailureEdges": true
        },
        {
          "id": "latest-session-40823d7852fe",
          "instruction": "pick up the water",
          "instructionNodeId": "agent:andy:instruction:latest-session-40823d7852fe",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-05-31T23:46:24.188Z",
          "updatedAt": "2026-06-01T17:47:05.490Z",
          "replayCount": 0,
          "lastScore": 0.9554169111668969,
          "chainType": "task-memory",
          "stepCount": 2,
          "orderedNodeIds": [
            "agent:andy:instruction:latest-session-40823d7852fe",
            "agent:andy:chain-node:latest-session-40823d7852fe:collect_water_x1",
            "agent:andy:chain-node:latest-session-40823d7852fe:use_on_bucket_water"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:chain-node:latest-session-40823d7852fe:collect_water_x1",
              "label": "collect water x1",
              "originalLabel": "collect water x1",
              "normalizedVisualLabel": "collect water",
              "displayQuantity": "x1",
              "detail": "Collect 1 water.",
              "rawCommand": "!collectBlocks(\"water\", 1)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"water\", 1)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "water",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 2,
              "nodeId": "agent:andy:chain-node:latest-session-40823d7852fe:use_on_bucket_water",
              "label": "use on bucket water",
              "originalLabel": "use on bucket water",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!useOn(\"bucket\", \"water\")",
              "rawCommand": "!useOn(\"bucket\", \"water\")",
              "category": "interact",
              "executableCommands": [
                "!useOn(\"bucket\", \"water\")"
              ],
              "skills": [
                {
                  "command": "useOn",
                  "args": [
                    "bucket",
                    "water"
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:latest-session-40823d7852fe",
            "agent:andy:chain-node:latest-session-40823d7852fe:collect_water_x1",
            "agent:andy:chain-node:latest-session-40823d7852fe:use_on_bucket_water",
            "agent:andy:chain-node:latest-session-40823d7852fe:failure",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:latest-session-40823d7852fe:failure"
          ],
          "edgeCount": 8,
          "hasFailureEdges": true
        },
        {
          "id": "latest-session-5dedbee92d14",
          "instruction": "pick up water",
          "instructionNodeId": "agent:andy:instruction:latest-session-5dedbee92d14",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-06-01T17:47:05.489Z",
          "updatedAt": "2026-06-01T17:47:32.252Z",
          "replayCount": 0,
          "lastScore": 3,
          "chainType": "task-memory",
          "stepCount": 6,
          "orderedNodeIds": [
            "agent:andy:instruction:latest-session-5dedbee92d14",
            "agent:andy:chain-node:latest-session-5dedbee92d14:collect_water_x1",
            "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water",
            "agent:andy:chain-node:latest-session-5dedbee92d14:look_at_position_190_71_214",
            "agent:andy:chain-node:latest-session-5dedbee92d14:search_water",
            "agent:andy:chain-node:latest-session-5dedbee92d14:go_to_coordinates_190_71_214_1",
            "agent:andy:chain-node:latest-session-5dedbee92d14:move_away_2"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:chain-node:latest-session-5dedbee92d14:collect_water_x1",
              "label": "collect water x1",
              "originalLabel": "collect water x1",
              "normalizedVisualLabel": "collect water",
              "displayQuantity": "x1",
              "detail": "Collect 1 water.",
              "rawCommand": "!collectBlocks(\"water\", 1)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"water\", 1)"
              ],
              "skills": [
                {
                  "command": "collectBlocks",
                  "args": [
                    "water",
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 2,
              "nodeId": "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water",
              "label": "use on bucket water",
              "originalLabel": "use on bucket water",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!useOn(\"bucket\", \"water\")",
              "rawCommand": "!useOn(\"bucket\", \"water\")",
              "category": "interact",
              "executableCommands": [
                "!useOn(\"bucket\", \"water\")"
              ],
              "skills": [
                {
                  "command": "useOn",
                  "args": [
                    "bucket",
                    "water"
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 3,
              "nodeId": "agent:andy:chain-node:latest-session-5dedbee92d14:look_at_position_190_71_214",
              "label": "look at position 190 71 214",
              "originalLabel": "look at position 190 71 214",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!lookAtPosition(190, 71, 214)",
              "rawCommand": "!lookAtPosition(190, 71, 214)",
              "category": "system",
              "executableCommands": [
                "!lookAtPosition(190, 71, 214)"
              ],
              "skills": [
                {
                  "command": "lookAtPosition",
                  "args": [
                    190,
                    71,
                    214
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 4,
              "nodeId": "agent:andy:chain-node:latest-session-5dedbee92d14:search_water",
              "label": "search water",
              "originalLabel": "search water",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "Search for water within 32 blocks.",
              "rawCommand": "!searchForBlock(\"water\", 32)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"water\", 32)"
              ],
              "skills": [
                {
                  "command": "searchForBlock",
                  "args": [
                    "water",
                    32
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 5,
              "nodeId": "agent:andy:chain-node:latest-session-5dedbee92d14:go_to_coordinates_190_71_214_1",
              "label": "go to coordinates 190 71 214 1",
              "originalLabel": "go to coordinates 190 71 214 1",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!goToCoordinates(190, 71, 214, 1)",
              "rawCommand": "!goToCoordinates(190, 71, 214, 1)",
              "category": "movement",
              "executableCommands": [
                "!goToCoordinates(190, 71, 214, 1)"
              ],
              "skills": [
                {
                  "command": "goToCoordinates",
                  "args": [
                    190,
                    71,
                    214,
                    1
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 6,
              "nodeId": "agent:andy:chain-node:latest-session-5dedbee92d14:move_away_2",
              "label": "move away 2",
              "originalLabel": "move away 2",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!moveAway(2)",
              "rawCommand": "!moveAway(2)",
              "category": "movement",
              "executableCommands": [
                "!moveAway(2)"
              ],
              "skills": [
                {
                  "command": "moveAway",
                  "args": [
                    2
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:latest-session-5dedbee92d14",
            "agent:andy:chain-node:latest-session-5dedbee92d14:collect_water_x1",
            "agent:andy:chain-node:latest-session-5dedbee92d14:use_on_bucket_water",
            "agent:andy:chain-node:latest-session-5dedbee92d14:look_at_position_190_71_214",
            "agent:andy:chain-node:latest-session-5dedbee92d14:search_water",
            "agent:andy:chain-node:latest-session-5dedbee92d14:go_to_coordinates_190_71_214_1",
            "agent:andy:chain-node:latest-session-5dedbee92d14:move_away_2",
            "agent:andy:chain-node:latest-session-5dedbee92d14:failure",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:latest-session-5dedbee92d14:failure"
          ],
          "edgeCount": 17,
          "hasFailureEdges": true
        },
        {
          "id": "latest-session-13743c67fe56",
          "instruction": "Removed 26 item(s) from player andy]",
          "instructionNodeId": "agent:andy:instruction:latest-session-13743c67fe56",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-06-01T20:30:25.344Z",
          "updatedAt": "2026-06-01T20:30:25.344Z",
          "replayCount": 0,
          "lastScore": null,
          "chainType": "task-memory",
          "stepCount": 2,
          "orderedNodeIds": [
            "agent:andy:instruction:latest-session-13743c67fe56",
            "agent:andy:chain-node:latest-session-13743c67fe56:stop",
            "agent:andy:chain-node:latest-session-13743c67fe56:use_on_bucket_water"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:chain-node:latest-session-13743c67fe56:stop",
              "label": "!stop",
              "originalLabel": "!stop",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!stop",
              "rawCommand": "!stop",
              "category": "system",
              "executableCommands": [
                "!stop"
              ],
              "skills": [
                {
                  "command": "stop",
                  "args": [],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            },
            {
              "index": 2,
              "nodeId": "agent:andy:chain-node:latest-session-13743c67fe56:use_on_bucket_water",
              "label": "use on bucket water",
              "originalLabel": "use on bucket water",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!useOn(\"bucket\", \"water\")",
              "rawCommand": "!useOn(\"bucket\", \"water\")",
              "category": "interact",
              "executableCommands": [
                "!useOn(\"bucket\", \"water\")"
              ],
              "skills": [
                {
                  "command": "useOn",
                  "args": [
                    "bucket",
                    "water"
                  ],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:latest-session-13743c67fe56",
            "agent:andy:chain-node:latest-session-13743c67fe56:stop",
            "agent:andy:chain-node:latest-session-13743c67fe56:use_on_bucket_water",
            "agent:andy:chain-node:latest-session-13743c67fe56:failure",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:latest-session-13743c67fe56:failure"
          ],
          "edgeCount": 8,
          "hasFailureEdges": true
        },
        {
          "id": "latest-session-f3ccdbb37c10",
          "instruction": "latest session",
          "instructionNodeId": "agent:andy:instruction:latest-session-f3ccdbb37c10",
          "sourcePlayer": "<current_sender>",
          "createdAt": "2026-06-01T20:32:57.620Z",
          "updatedAt": "2026-06-02T22:10:47.715Z",
          "replayCount": 0,
          "lastScore": null,
          "chainType": "task-memory",
          "stepCount": 1,
          "orderedNodeIds": [
            "agent:andy:instruction:latest-session-f3ccdbb37c10",
            "agent:andy:chain-node:latest-session-f3ccdbb37c10:gotosurface"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:chain-node:latest-session-f3ccdbb37c10:gotosurface",
              "label": "!goToSurface",
              "originalLabel": "!goToSurface",
              "normalizedVisualLabel": null,
              "displayQuantity": null,
              "detail": "!goToSurface",
              "rawCommand": "!goToSurface",
              "category": "system",
              "executableCommands": [
                "!goToSurface"
              ],
              "skills": [
                {
                  "command": "goToSurface",
                  "args": [],
                  "source": "BOT_COMMANDS.md"
                }
              ],
              "outputItem": null,
              "requiredQuantity": null,
              "targetItem": null,
              "maxAttempts": null,
              "signalModeSupported": [],
              "feedback": "",
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:latest-session-f3ccdbb37c10",
            "agent:andy:chain-node:latest-session-f3ccdbb37c10:gotosurface",
            "agent:andy:chain-node:latest-session-f3ccdbb37c10:failure",
            "agent:andy:instruction:task-water-bucket-v1",
            "agent:andy:instruction:task-flint-and-steel-v1",
            "agent:andy:instruction:task-stone-shovel-v1"
          ],
          "failureNodeIds": [
            "agent:andy:chain-node:latest-session-f3ccdbb37c10:failure"
          ],
          "edgeCount": 6,
          "hasFailureEdges": true
        },
        {
          "id": "manual-chunk-crafting_table-1f06262c",
          "instruction": "Crafting Table",
          "instructionNodeId": "agent:andy:instruction:manual-chunk-crafting_table-1f06262c",
          "sourcePlayer": null,
          "createdAt": "2026-05-21T18:42:40.010Z",
          "updatedAt": "2026-05-21T19:57:38.056Z",
          "replayCount": 0,
          "lastScore": null,
          "chainType": "manual-chunk",
          "stepCount": 4,
          "orderedNodeIds": [
            "agent:andy:instruction:manual-chunk-crafting_table-1f06262c",
            "agent:andy:unit:48acaa32aa3b",
            "agent:andy:unit:3429ed64733a",
            "agent:andy:unit:6fbddb5b74b9",
            "agent:andy:unit:4b6944cf0bf2"
          ],
          "steps": [
            {
              "index": 1,
              "nodeId": "agent:andy:unit:48acaa32aa3b",
              "label": "search oak log",
              "rawCommand": "!searchForBlock(\"oak_log\", 511)",
              "category": "search",
              "executableCommands": [
                "!searchForBlock(\"oak_log\", 511)"
              ],
              "ok": true
            },
            {
              "index": 2,
              "nodeId": "agent:andy:unit:3429ed64733a",
              "label": "collect oak log x3",
              "rawCommand": "!collectBlocks(\"oak_log\", 3)",
              "category": "collect",
              "executableCommands": [
                "!collectBlocks(\"oak_log\", 3)"
              ],
              "ok": true
            },
            {
              "index": 3,
              "nodeId": "agent:andy:unit:6fbddb5b74b9",
              "label": "craft oak planks x2",
              "rawCommand": "!craftRecipe(\"oak_planks\", 2)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"oak_planks\", 2)"
              ],
              "ok": true
            },
            {
              "index": 4,
              "nodeId": "agent:andy:unit:4b6944cf0bf2",
              "label": "craft crafting table x1",
              "rawCommand": "!craftRecipe(\"crafting_table\", 1)",
              "category": "craft",
              "executableCommands": [
                "!craftRecipe(\"crafting_table\", 1)"
              ],
              "ok": true
            }
          ],
          "visibleNodeIds": [
            "agent:andy:instruction:manual-chunk-crafting_table-1f06262c",
            "agent:andy:unit:48acaa32aa3b",
            "agent:andy:unit:3429ed64733a",
            "agent:andy:unit:6fbddb5b74b9",
            "agent:andy:unit:4b6944cf0bf2"
          ],
          "failureNodeIds": [],
          "edgeCount": 1,
          "hasFailureEdges": false
        }
      ],
      "editMetadata": {
        "file": "/Users/wavy/Documents/Internshit/Mindcraft/mindcraft-develop/bots/andy/memory_graph_edits.json",
        "updatedAt": "2026-05-21T19:57:38.056Z",
        "nodeEditCount": 29,
        "edgeEditCount": 1,
        "chunkCount": 1
      },
      "exportGraphMLPath": "./memory-exports/andy.graphml"
    }
  ]
};
