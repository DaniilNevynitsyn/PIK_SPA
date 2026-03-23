export type PinType = 'input' | 'output';

export interface Pin {
  id: string;
  elementId: string;
  type: PinType;
  index: number; // For multiple inputs/outputs
  state: number; // 0 or 1
}

export type ElementType = 'AND' | 'OR' | 'NOT' | 'XOR' | 'NAND' | 'NOR' | 'XNOR' | 'SWITCH' | 'LED' | 'CLOCK';

export interface LogicElement {
  id: string;
  type: ElementType;
  position: { x: number; y: number };
  inputs: string[]; // Pin IDs
  outputs: string[]; // Pin IDs
  label?: string;
  properties?: Record<string, any>;
}

export interface Wire {
  id: string;
  fromPinId: string;
  toPinId: string;
  label?: string;
}

export interface Circuit {
  elements: Record<string, LogicElement>;
  pins: Record<string, Pin>;
  wires: Wire[];
}

export interface SimulationState {
  circuit: Circuit;
  tick: number;
}
