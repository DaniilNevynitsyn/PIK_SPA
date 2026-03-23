import type { Circuit, ElementType, LogicElement, Pin } from './types';

export const INITIAL_CIRCUIT: Circuit = {
  elements: {},
  pins: {},
  wires: [],
};

export function simulateStep(circuit: Circuit, tick: number = 0, instant: boolean = false): Circuit {
  let currentCircuit = { ...circuit };
  let iterations = 0;
  // Increase iterations to 50 for complex feedback systems like JK Flip-Flops
  const maxIterations = instant ? 50 : 1; 

  let changed = true;
  while (changed && iterations < maxIterations) {
    iterations++;
    changed = false;
    const nextPins = { ...currentCircuit.pins };

    // 1. Group Pins into Nets using Wires (Union-Find)
    const parent: Record<string, string> = {};
    const find = (id: string): string => {
      if (!parent[id]) parent[id] = id;
      if (parent[id] === id) return id;
      parent[id] = find(parent[id]);
      return parent[id];
    };

    const union = (id1: string, id2: string) => {
      const root1 = find(id1);
      const root2 = find(id2);
      if (root1 !== root2) parent[root1] = root2;
    };

    for (const pinId in currentCircuit.pins) find(pinId);
    for (const wire of currentCircuit.wires) union(wire.fromPinId, wire.toPinId);

    const nets: Record<string, string[]> = {};
    for (const pinId in currentCircuit.pins) {
      const root = find(pinId);
      if (!nets[root]) nets[root] = [];
      nets[root].push(pinId);
    }

    // 2. Resolve state for each Net
    for (const root in nets) {
      const pinIds = nets[root];
      let netState = 0;
      let driven = false;

      for (const pinId of pinIds) {
        const pin = currentCircuit.pins[pinId];
        if (pin.type === 'output') {
          netState = Math.max(netState, pin.state);
          driven = true;
        }
      }

      if (driven) {
        for (const pinId of pinIds) {
          if (nextPins[pinId].state !== netState) {
            nextPins[pinId] = { ...nextPins[pinId], state: netState };
            changed = true;
          }
        }
      }
    }

    // 3. Update Gate Logic
    for (const elementId in currentCircuit.elements) {
      const element = currentCircuit.elements[elementId];
      const inputs = element.inputs.map(id => nextPins[id].state);
      const outputs = element.outputs.map(id => nextPins[id]);

      let newState = 0;
      switch (element.type) {
        case 'AND': newState = inputs.every(s => s === 1) ? 1 : 0; break;
        case 'OR': newState = inputs.some(s => s === 1) ? 1 : 0; break;
        case 'NOT': newState = inputs[0] === 1 ? 0 : 1; break;
        case 'XOR': newState = inputs.reduce((acc, s) => acc ^ s, 0); break;
        case 'NAND': newState = inputs.every(s => s === 1) ? 0 : 1; break;
        case 'NOR': newState = inputs.some(s => s === 1) ? 0 : 1; break;
        case 'XNOR': newState = inputs.reduce((acc, s) => acc ^ s, 0) === 0 ? 1 : 0; break;
        case 'SWITCH': continue;
        case 'LED': continue;
        case 'CLOCK':
          const period = element.properties?.period || 5;
          newState = (Math.floor(tick / period) % 2 === 0) ? 1 : 0;
          break;
      }

      if (outputs.length > 0) {
        if (nextPins[outputs[0].id].state !== newState) {
          nextPins[outputs[0].id] = { ...outputs[0], state: newState };
          changed = true;
        }
      }
    }

    currentCircuit = { ...currentCircuit, pins: nextPins };
  }

  return currentCircuit;
}

export function createElement(type: ElementType, x: number, y: number): { element: LogicElement; pins: Pin[] } {
  const id = Math.random().toString(36).substr(2, 9);
  const pins: Pin[] = [];
  const inputs: string[] = [];
  const outputs: string[] = [];
  const addPin = (pinType: 'input' | 'output', index: number) => {
    const pinId = `p_${id}_${pinType}_${index}`;
    const pin = { id: pinId, elementId: id, type: pinType, index, state: 0 };
    pins.push(pin);
    if (pinType === 'input') inputs.push(pinId); else outputs.push(pinId);
  };
  switch (type) {
    case 'AND': case 'OR': case 'XOR': case 'NAND': case 'NOR': case 'XNOR':
      addPin('input', 0); addPin('input', 1); addPin('output', 0); break;
    case 'NOT': addPin('input', 0); addPin('output', 0); break;
    case 'SWITCH': addPin('output', 0); break;
    case 'LED': addPin('input', 0); break;
    case 'CLOCK': addPin('output', 0); break;
  }
  return { element: { id, type, position: { x, y }, inputs, outputs }, pins };
}
