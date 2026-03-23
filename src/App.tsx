import React, { useState, useEffect } from 'react';
import './index.css';
import { simulateStep, createElement } from './logic/engine';
import type { Circuit, ElementType } from './logic/types';
import SchematicEditor from './components/SchematicEditor';

type Tab = 'schematic' | 'signals' | 'analysis' | 'about';
type PropagationMode = 'standard' | 'instant';

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<Tab>('schematic');
  const [isRunning, setIsRunning] = useState<boolean>(true);
  const [propagationMode, setPropagationMode] = useState<PropagationMode>('standard');
  const [frequency, setFrequency] = useState<number>(10); // Hz
  const [bufferSize, setBufferSize] = useState<number>(50);
  const [tick, setTick] = useState<number>(0);
  
  const [circuit, setCircuit] = useState<Circuit>(() => {
    const sw = createElement('SWITCH', 100, 100);
    const clock = createElement('CLOCK', 100, 220);
    const and = createElement('NAND', 300, 150);
    const led = createElement('LED', 500, 150);
    return {
      elements: {
        [sw.element.id]: { ...sw.element, label: 'Enable A' },
        [clock.element.id]: { ...clock.element, label: 'Main Clock' },
        [and.element.id]: and.element,
        [led.element.id]: { ...led.element, label: 'Output Y' },
      },
      pins: {
        ...sw.pins.reduce((acc, p) => ({ ...acc, [p.id]: p }), {}),
        ...clock.pins.reduce((acc, p) => ({ ...acc, [p.id]: p }), {}),
        ...and.pins.reduce((acc, p) => ({ ...acc, [p.id]: p }), {}),
        ...led.pins.reduce((acc, p) => ({ ...acc, [p.id]: p }), {}),
      },
      wires: [
        { id: 'w1', fromPinId: sw.element.outputs[0], toPinId: and.element.inputs[0] },
        { id: 'w2', fromPinId: clock.element.outputs[0], toPinId: and.element.inputs[1] },
        { id: 'w3', fromPinId: and.element.outputs[0], toPinId: led.element.inputs[0] },
      ],
    };
  });

  const [history, setHistory] = useState<any[]>([]);
  const [signalOrder, setSignalOrder] = useState<string[]>([]);

  useEffect(() => {
    const ids = Object.values(circuit.elements)
      .filter(el => el.type === 'SWITCH' || el.type === 'CLOCK' || el.type === 'LED')
      .map(el => el.id);
    setSignalOrder(prev => {
      const existing = new Set(prev);
      const added = ids.filter(id => !existing.has(id));
      if (added.length === 0 && prev.length === ids.length) return prev;
      return [...prev.filter(id => circuit.elements[id]), ...added];
    });
  }, [Object.keys(circuit.elements).length]);

  // Simulation Loop
  useEffect(() => {
    if (!isRunning) return;
    const interval = setInterval(() => {
      setTick(t => t + 1);
      setCircuit(prev => {
        const next = simulateStep(prev, tick, propagationMode === 'instant');
        const snapshot: Record<string, number> = {};
        Object.values(next.elements).forEach(el => {
          snapshot[el.id] = (el.type === 'LED' ? next.pins[el.inputs[0]]?.state : next.pins[el.outputs[0]]?.state) || 0;
        });
        setHistory(h => [...h.slice(-(bufferSize - 1)), snapshot]);
        return next;
      });
    }, 1000 / frequency);
    return () => clearInterval(interval);
  }, [tick, isRunning, propagationMode, bufferSize, frequency]);

  const handleAddElement = (type: ElementType) => {
    const { element, pins } = createElement(type, 100, 100);
    setCircuit(prev => ({
      ...prev,
      elements: { ...prev.elements, [element.id]: element },
      pins: { ...prev.pins, ...pins.reduce((acc, p) => ({ ...acc, [p.id]: p }), {}) }
    }));
  };

  const handleMoveSignal = (id: string, direction: 'up' | 'down') => {
    const idx = signalOrder.indexOf(id);
    if (idx === -1) return;
    const nextIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (nextIdx < 0 || nextIdx >= signalOrder.length) return;
    const nextOrder = [...signalOrder];
    [nextOrder[idx], nextOrder[nextIdx]] = [nextOrder[nextIdx], nextOrder[idx]];
    setSignalOrder(nextOrder);
  };

  const handleDeleteElements = (ids: string[]) => {
    setCircuit(prev => {
      let nextCircuit = { ...prev };
      ids.forEach(id => {
        const element = nextCircuit.elements[id];
        if (!element) return;
        const nextElements = { ...nextCircuit.elements };
        delete nextElements[id];
        const pIds = new Set([...element.inputs, ...element.outputs]);
        const nextPins = { ...nextCircuit.pins };
        pIds.forEach(pId => delete nextPins[pId]);
        const nextWires = nextCircuit.wires.filter(w => !pIds.has(w.fromPinId) && !pIds.has(w.toPinId));
        nextCircuit = { ...nextCircuit, elements: nextElements, pins: nextPins, wires: nextWires };
      });
      return nextCircuit;
    });
  };

  const handleCopyElements = (ids: string[]) => {
    setCircuit(prev => {
      const idMap: Record<string, string> = {}; 
      const pinMap: Record<string, string> = {};
      const newElements: Record<string, any> = { ...prev.elements };
      const newPins: Record<string, any> = { ...prev.pins };
      const newWires = [...prev.wires];
      ids.forEach(id => {
        const el = prev.elements[id];
        if (!el) return;
        const newId = Math.random().toString(36).substr(2, 9);
        idMap[id] = newId;
        const clonedEl = { ...el, id: newId, position: { x: el.position.x + 40, y: el.position.y + 40 }, 
          inputs: el.inputs.map((pId, idx) => { const newPId = `p_${newId}_in_${idx}`; pinMap[pId] = newPId; newPins[newPId] = { ...prev.pins[pId], id: newPId, elementId: newId }; return newPId; }),
          outputs: el.outputs.map((pId, idx) => { const newPId = `p_${newId}_out_${idx}`; pinMap[pId] = newPId; newPins[newPId] = { ...prev.pins[pId], id: newPId, elementId: newId }; return newPId; })
        };
        newElements[newId] = clonedEl;
      });
      prev.wires.forEach(w => {
        if (idMap[prev.pins[w.fromPinId].elementId] && idMap[prev.pins[w.toPinId].elementId]) {
          newWires.push({ ...w, id: `w_${Math.random().toString(36).substr(2, 9)}`, fromPinId: pinMap[w.fromPinId], toPinId: pinMap[w.toPinId] });
        }
      });
      return { ...prev, elements: newElements, pins: newPins, wires: newWires };
    });
  };

  const handleUpdateLabel = (id: string, type: 'element' | 'wire', label: string) => {
    setCircuit(prev => {
      if (type === 'element') return { ...prev, elements: { ...prev.elements, [id]: { ...prev.elements[id], label } } };
      return { ...prev, wires: prev.wires.map(w => w.id === id ? { ...w, label } : w) };
    });
  };

  const handleUpdateProperties = (id: string, properties: Record<string, any>) => {
    setCircuit(prev => ({ ...prev, elements: { ...prev.elements, [id]: { ...prev.elements[id], properties: { ...prev.elements[id].properties, ...properties } } } }));
  };

  return (
    <div className="app-container">
      <header className="header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <div className="logo">LogicFlow</div>
          <button onClick={() => setIsRunning(!isRunning)} className={`btn-control ${isRunning ? 'running' : 'paused'}`}>
            {isRunning ? '⏸ Pause' : '▶ Resume'}
          </button>
        </div>
        <nav className="tabs">
          {(['schematic', 'signals', 'analysis', 'about'] as Tab[]).map(t => (
            <div key={t} className={`tab ${activeTab === t ? 'active' : ''}`} onClick={() => setActiveTab(t)}>
              {t === 'analysis' ? 'Digital Analysis' : (t === 'signals' ? 'Signal Analyzer' : t.charAt(0).toUpperCase() + t.slice(1))}
            </div>
          ))}
        </nav>
        <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', width: '220px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontFamily: 'monospace' }}>
          {propagationMode === 'instant' ? '⚡ Instant' : '⏳ Delay'} | {frequency}Hz | T={tick}
        </div>
      </header>

      <main className="main-content">
        {activeTab === 'schematic' && (
          <>
            <aside className="sidebar">
              <div className="library-grid">
                {(['AND', 'OR', 'NOT', 'XOR', 'NAND', 'NOR', 'XNOR', 'SWITCH', 'LED', 'CLOCK'] as ElementType[]).map(type => (
                  <div key={type} className="element-item" onClick={() => handleAddElement(type)}>
                    <div className="element-icon">{type[0] === 'N' ? type.slice(0,2) : type[0]}</div>
                    <div style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>{type}</div>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 'auto', padding: '15px', borderTop: '1px solid var(--border-color)' }}>
                <div style={{ marginBottom: '15px' }}>
                  <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '8px' }}>Simulation Speed: {frequency}Hz</label>
                  <input type="range" min="1" max="100" value={frequency} onChange={e => setFrequency(parseInt(e.target.value))} style={{ width: '100%', accentColor: 'var(--accent-cyan)' }} />
                </div>
                <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '8px' }}>Logic Model:</label>
                <div className="mode-toggle">
                  <button className={propagationMode === 'standard' ? 'active' : ''} onClick={() => setPropagationMode('standard')}>Standard</button>
                  <button className={propagationMode === 'instant' ? 'active' : ''} onClick={() => setPropagationMode('instant')}>Instant</button>
                </div>
              </div>
            </aside>
            <section className="canvas-container">
              <SchematicEditor circuit={circuit} setCircuit={setCircuit} onDeleteElement={id => handleDeleteElements([id])} onDeleteElements={handleDeleteElements} onCopyElements={handleCopyElements} onUpdateLabel={handleUpdateLabel} onUpdateProperties={handleUpdateProperties} />
            </section>
          </>
        )}

        {activeTab === 'signals' && (
          <div className="signal-view">
            <h2>Signal Analyzer</h2>
            <div className="table-container">
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border-color)' }}><th style={{ padding: '15px' }}>Element</th><th style={{ padding: '15px' }}>Type</th><th style={{ padding: '15px' }}>State</th></tr></thead>
                <tbody>
                  {Object.values(circuit.elements).map(el => (
                    <tr key={el.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                      <td style={{ padding: '15px', color: 'var(--accent-cyan)' }}>{el.label || el.type}</td><td style={{ padding: '15px', opacity: 0.7 }}>{el.type}</td>
                      <td style={{ padding: '15px' }}>
                        <span className={`state-badge ${(el.type === 'LED' ? circuit.pins[el.inputs[0]]?.state : circuit.pins[el.outputs[0]]?.state) === 1 ? 'on' : 'off'}`}>
                          {(el.type === 'LED' ? circuit.pins[el.inputs[0]]?.state : circuit.pins[el.outputs[0]]?.state)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'analysis' && (
          <div className="signal-view">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '30px' }}>
              <h2>Digital Analysis Waveforms</h2>
              <div style={{ display: 'flex', gap: '20px', alignItems: 'center' }}>
                <button onClick={() => setHistory([])} className="btn-small" style={{ width: 'auto', padding: '0 10px' }}>Clear History</button>
                <label style={{ fontSize: '0.8rem' }}>Buffer: <input type="number" value={bufferSize} onChange={e => setBufferSize(parseInt(e.target.value) || 10)} style={{ width: '60px', background: '#333', border: 'none', color: 'white', padding: '4px' }} /></label>
              </div>
            </div>
            {signalOrder.map(id => {
              const el = circuit.elements[id];
              if (!el) return null;
              return (
                <div key={el.id} style={{ marginBottom: '25px', display: 'flex', gap: '20px' }}>
                  <div style={{ width: '150px' }}>
                    <div style={{ fontSize: '0.8rem', color: 'var(--accent-cyan)', fontWeight: 'bold' }}>{el.label || el.type}</div>
                    <div style={{ display: 'flex', gap: '5px', marginTop: '5px' }}>
                      <button className="btn-small" onClick={() => handleMoveSignal(el.id, 'up')}>▲</button>
                      <button className="btn-small" onClick={() => handleMoveSignal(el.id, 'down')}>▼</button>
                    </div>
                  </div>
                  <div style={{ flex: 1, height: '40px', background: 'rgba(255,255,255,0.02)', borderRadius: '6px', overflow: 'hidden', display: 'flex', alignItems: 'flex-end', border: '1px solid var(--border-color)' }}>
                    {history.map((snap, i) => (
                      <div key={i} style={{ flex: 1, height: snap[el.id] === 1 ? '100%' : '15%', background: snap[el.id] === 1 ? 'var(--accent-cyan)' : 'transparent', borderLeft: '1px solid rgba(255,255,255,0.05)', opacity: 0.8 }}></div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'about' && (
          <div style={{ padding: '60px', maxWidth: '800px' }}>
            <h1>LogicFlow SDK</h1>
            <p style={{ color: 'var(--text-secondary)', lineHeight: '1.6' }}>Professional simulation environment for logic circuits. Optimized for complex feedback systems using integrated specialized gates.</p>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;
