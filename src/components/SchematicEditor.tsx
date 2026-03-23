import React, { useState, useRef, useEffect } from 'react';
import type { Circuit, LogicElement, Pin, Wire } from '../logic/types';

interface Props {
  circuit: Circuit;
  setCircuit: React.Dispatch<React.SetStateAction<Circuit>>;
  onDeleteElement: (id: string) => void;
  onDeleteElements: (ids: string[]) => void;
  onCopyElements: (ids: string[]) => void;
  onUpdateLabel: (id: string, type: 'element' | 'wire', label: string) => void;
  onUpdateProperties: (id: string, properties: Record<string, any>) => void;
}

const SchematicEditor: React.FC<Props> = ({ 
  circuit, setCircuit, onDeleteElement, onDeleteElements, onCopyElements, onUpdateLabel, onUpdateProperties 
}) => {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [hoveringId, setHoveringId] = useState<string | null>(null);
  const [wiringFrom, setWiringFrom] = useState<string | null>(null);
  
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectionBox, setSelectionBox] = useState<{ x1: number, y1: number, x2: number, y2: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.size > 0) {
          onDeleteElements(Array.from(selectedIds));
          setSelectedIds(new Set());
        }
      }
      if (e.ctrlKey && e.key === 'c') {
        if (selectedIds.size > 0) {
          localStorage.setItem('logic_clipboard', JSON.stringify(Array.from(selectedIds)));
        }
      }
      if (e.ctrlKey && e.key === 'v') {
        const clipboard = localStorage.getItem('logic_clipboard');
        if (clipboard) {
          onCopyElements(JSON.parse(clipboard));
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedIds, onDeleteElements, onCopyElements]);

  const getMousePos = (e: React.MouseEvent | MouseEvent) => {
    if (!svgRef.current || e.clientX === undefined) return { x: 0, y: 0 };
    const rect = svgRef.current.getBoundingClientRect();
    return {
      x: Math.round((e.clientX - rect.left) / 20) * 20,
      y: Math.round((e.clientY - rect.top) / 20) * 20
    };
  };

  const handleMouseDown = (e: React.MouseEvent, id?: string) => {
    const pos = getMousePos(e);
    if (id) {
      e.stopPropagation();
      setDraggingId(id);
      const element = circuit.elements[id];
      setDragOffset({ x: pos.x - element.position.x, y: pos.y - element.position.y });
      
      if (!e.shiftKey && !selectedIds.has(id)) {
        setSelectedIds(new Set([id]));
      } else if (e.shiftKey) {
        const next = new Set(selectedIds);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        setSelectedIds(next);
      }
    } else {
      setSelectionBox({ x1: pos.x, y1: pos.y, x2: pos.x, y2: pos.y });
      if (!e.shiftKey) setSelectedIds(new Set());
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const pos = getMousePos(e);
    if (draggingId) {
      const dx = pos.x - dragOffset.x - circuit.elements[draggingId].position.x;
      const dy = pos.y - dragOffset.y - circuit.elements[draggingId].position.y;
      
      if (selectedIds.has(draggingId)) {
        setCircuit(prev => {
          const nextElements = { ...prev.elements };
          selectedIds.forEach(id => {
            nextElements[id] = {
              ...nextElements[id],
              position: { 
                x: nextElements[id].position.x + dx, 
                y: nextElements[id].position.y + dy 
              }
            };
          });
          return { ...prev, elements: nextElements };
        });
      } else {
        setCircuit(prev => ({
          ...prev,
          elements: {
            ...prev.elements,
            [draggingId]: {
              ...prev.elements[draggingId],
              position: { x: pos.x - dragOffset.x, y: pos.y - dragOffset.y }
            }
          }
        }));
      }
    } else if (selectionBox) {
      setSelectionBox(prev => prev ? { ...prev, x2: pos.x, y2: pos.y } : null);
    }
  };

  const handleMouseUp = () => {
    if (selectionBox) {
      const { x1, y1, x2, y2 } = selectionBox;
      const left = Math.min(x1, x2);
      const top = Math.min(y1, y2);
      const right = Math.max(x1, x2);
      const bottom = Math.max(y1, y2);
      const newlySelected = new Set(selectedIds);
      Object.values(circuit.elements).forEach(el => {
        const { x, y } = el.position;
        if (x >= left && x <= right && y >= top && y <= bottom) newlySelected.add(el.id);
      });
      setSelectedIds(newlySelected);
      setSelectionBox(null);
    }
    setDraggingId(null);
  };

  const handlePinClick = (pinId: string) => {
    if (!wiringFrom) {
      setWiringFrom(pinId);
    } else {
      if (wiringFrom !== pinId) {
        const newWire: Wire = {
          id: `w_${Math.random().toString(36).substr(2, 9)}`,
          fromPinId: wiringFrom,
          toPinId: pinId
        };
        setCircuit(prev => ({ ...prev, wires: [...prev.wires, newWire] }));
      }
      setWiringFrom(null);
    }
  };

  const toggleSwitch = (elementId: string) => {
    const element = circuit.elements[elementId];
    if (element.type === 'SWITCH') {
      const pinId = element.outputs[0];
      setCircuit(prev => ({
        ...prev,
        pins: {
          ...prev.pins,
          [pinId]: { ...prev.pins[pinId], state: prev.pins[pinId].state === 1 ? 0 : 1 }
        }
      }));
    }
  };

  const handleElementDoubleClick = (el: LogicElement) => {
    if (el.type === 'CLOCK') {
      const period = window.prompt(`Enter clock period (ticks, 1 tick = 100ms):`, (el.properties?.period || 5).toString());
      if (period !== null) {
        onUpdateProperties(el.id, { period: parseInt(period, 10) || 5 });
        return;
      }
    }
    const name = window.prompt(`Enter element label:`, el.label || el.type);
    if (name !== null) onUpdateLabel(el.id, 'element', name);
  };

  const renderPin = (pin: Pin, x: number, y: number) => (
    <circle
      key={pin.id} cx={x} cy={y} r={5}
      fill={pin.state === 1 ? 'var(--accent-cyan)' : 'rgba(255,255,255,0.2)'}
      stroke={wiringFrom === pin.id ? 'white' : 'transparent'}
      strokeWidth={2}
      onClick={(e) => { e.stopPropagation(); handlePinClick(pin.id); }}
      style={{ cursor: 'pointer', transition: 'fill 0.1s ease' }}
    />
  );

  return (
    <svg 
      ref={svgRef} className="canvas-container"
      onMouseMove={handleMouseMove} onMouseUp={handleMouseUp}
      onClick={() => setWiringFrom(null)}
      style={{ width: '100%', height: '100%', display: 'block' }}
    >
      <defs>
        <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(255,255,255,0.03)" strokeWidth="0.5"/>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#grid)" onMouseDown={(e) => handleMouseDown(e)} />

      {circuit.wires.map(wire => {
        const fromPin = circuit.pins[wire.fromPinId];
        const toPin = circuit.pins[wire.toPinId];
        const start = { px: circuit.elements[fromPin.elementId].position.x + (fromPin.type === 'input' ? 0 : 80), py: circuit.elements[fromPin.elementId].position.y + (fromPin.index + 1) * 20 };
        const end = { px: circuit.elements[toPin.elementId].position.x + (toPin.type === 'input' ? 0 : 80), py: circuit.elements[toPin.elementId].position.y + (toPin.index + 1) * 20 };
        return (
          <g key={wire.id} onDoubleClick={() => { const name = window.prompt('Enter wire label:', wire.label || ''); if (name !== null) onUpdateLabel(wire.id, 'wire', name); }}>
            <line x1={start.px} y1={start.py} x2={end.px} y2={end.py} stroke={fromPin.state === 1 ? 'var(--accent-cyan)' : '#444'} strokeWidth={2} strokeLinecap="round" />
            {wire.label && <text x={(start.px + end.px) / 2} y={(start.py + end.py) / 2 - 5} fill="var(--text-secondary)" fontSize="10" textAnchor="middle">{wire.label}</text>}
          </g>
        );
      })}

      {Object.values(circuit.elements).map(el => (
        <g 
          key={el.id} transform={`translate(${el.position.x}, ${el.position.y})`}
          onMouseEnter={() => setHoveringId(el.id)} onMouseLeave={() => setHoveringId(null)}
          onDoubleClick={(e) => { e.stopPropagation(); handleElementDoubleClick(el); }}
        >
          <rect
            width={80} height={el.inputs.length > 2 ? el.inputs.length * 20 + 20 : 60} rx={8} fill="var(--bg-card)"
            stroke={selectedIds.has(el.id) ? 'var(--accent-cyan)' : (((el.type === 'LED' && circuit.pins[el.inputs[0]]?.state === 1) || (el.type === 'CLOCK' && circuit.pins[el.outputs[0]]?.state === 1)) ? 'var(--accent-cyan)' : 'var(--border-color)')}
            strokeWidth={selectedIds.has(el.id) ? 2 : 1}
            onMouseDown={(e) => handleMouseDown(e, el.id)}
            onClick={() => { if (el.type === 'SWITCH') toggleSwitch(el.id); }}
            style={{ cursor: draggingId === el.id ? 'grabbing' : 'grab' }}
            className={(((el.type === 'LED' && circuit.pins[el.inputs[0]]?.state === 1) || (el.type === 'CLOCK' && circuit.pins[el.outputs[0]]?.state === 1)) ? 'active-glow' : '')}
          />
          {hoveringId === el.id && (
            <g onClick={(e) => { e.stopPropagation(); onDeleteElement(el.id); }} style={{ cursor: 'pointer' }}>
              <circle cx={72} cy={8} r={8} fill="#ff4444" /><text x={72} y={11} textAnchor="middle" fill="white" fontSize="10" fontWeight="bold">×</text>
            </g>
          )}
          <text x={40} y={35} textAnchor="middle" fill="var(--text-primary)" fontSize="12" fontWeight="bold" pointerEvents="none">{el.label || el.type}</text>
          {el.inputs.map((pinId, index) => renderPin(circuit.pins[pinId], 0, (index + 1) * 20))}
          {el.outputs.map((pinId, index) => renderPin(circuit.pins[pinId], 80, (index + 1) * 20))}
        </g>
      ))}

      {selectionBox && (
        <rect
          x={Math.min(selectionBox.x1, selectionBox.x2)} y={Math.min(selectionBox.y1, selectionBox.y2)}
          width={Math.abs(selectionBox.x2 - selectionBox.x1)} height={Math.abs(selectionBox.y2 - selectionBox.y1)}
          fill="rgba(0, 255, 208, 0.1)" stroke="var(--accent-cyan)" strokeWidth={1} strokeDasharray="4" pointerEvents="none"
        />
      )}
    </svg>
  );
};

export default SchematicEditor;
