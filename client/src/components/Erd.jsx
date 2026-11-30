import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ReactFlow, ReactFlowProvider, Background, Controls, MiniMap, Handle, Position, Panel,
  BaseEdge, EdgeLabelRenderer, getSmoothStepPath, useNodesState, useReactFlow,
} from '@xyflow/react';

// Preferred starting positions. Any table not listed is placed automatically.
const LAYOUT = {
  authors: { x: 0, y: 0 }, publishers: { x: 0, y: 170 }, categories: { x: 0, y: 340 },
  books: { x: 450, y: 40 }, borrow_records: { x: 900, y: 70 },
  violations: { x: 900, y: 450 }, members: { x: 1350, y: 0 }, users: { x: 1350, y: 360 },
  staff: { x: 1800, y: 380 }, signup_requests: { x: 450, y: 470 },
};
const placeFor = (name, i) => LAYOUT[name] || { x: (i % 4) * 450, y: 620 + Math.floor(i / 4) * 320 };

function TableNode({ data }) {
  return (
    <div className={`erd-table${data.active ? ' active' : ''}${data.dim ? ' dim' : ''}`}>
      <div className="erd-title">{data.table.name.toUpperCase()}</div>
      {data.table.columns.map((c) => (
        <div className="erd-row" key={c.name}>
          {['left', 'right'].map((side) => ['source', 'target'].map((type) => (
            <Handle key={`${side}-${type}`} id={`${c.name}-${side}-${type}`} type={type}
              position={side === 'left' ? Position.Left : Position.Right} isConnectable={false} />
          )))}
          <span className="erd-keys">
            {c.pk && <b className="key pk">PK</b>}
            {c.fk && <b className="key fk">FK</b>}
            {!c.pk && c.unique && <b className="key uq">UQ</b>}
          </span>
          <span className="erd-col">{c.name}{c.nullable && <em title="Nullable">?</em>}</span>
          <span className="erd-type" title={c.type}>{c.type.startsWith('enum') ? 'enum(…)' : c.type}</span>
        </div>
      ))}
    </div>
  );
}

function CardinalityEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, style }) {
  const [path] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 12, offset: 34 });
  const label = (x, y, position, text) => (
    <div className={`erd-card${data.active ? ' active' : ''}${data.dim ? ' dim' : ''}`}
      style={{ transform: `translate(-50%, -50%) translate(${x + (position === Position.Left ? -21 : 21)}px, ${y - 11}px)` }}>
      {text}
    </div>
  );
  return (
    <>
      <BaseEdge id={id} path={path} style={style} />
      <EdgeLabelRenderer>
        {label(sourceX, sourceY, sourcePosition, data.parent)}
        {label(targetX, targetY, targetPosition, data.child)}
      </EdgeLabelRenderer>
    </>
  );
}

const nodeTypes = { table: TableNode };
const edgeTypes = { cardinality: CardinalityEdge };

function Diagram({ schema, selected, onSelect }) {
  const initial = useMemo(
    () => schema.tables.map((table, i) => ({ id: table.name, type: 'table', position: placeFor(table.name, i), data: { table } })),
    [schema]
  );
  const [nodes, setNodes, onNodesChange] = useNodesState(initial);
  const [focus, setFocus] = useState(null);
  const { fitView } = useReactFlow();

  useEffect(() => { setNodes(initial); }, [initial, setNodes]);

  const related = useMemo(() => {
    if (!focus) return null;
    const set = new Set([focus]);
    schema.relationships.forEach((r) => {
      if (r.parentTable === focus) set.add(r.childTable);
      if (r.childTable === focus) set.add(r.parentTable);
    });
    return set;
  }, [focus, schema]);

  const shown = nodes.map((n) => ({ ...n, data: { ...n.data, active: n.id === focus, dim: related ? !related.has(n.id) : false } }));

  // Edges attach to the exact PK and FK rows, on whichever sides face each other.
  const edges = schema.relationships.map((r) => {
    const parent = nodes.find((n) => n.id === r.parentTable)?.position || { x: 0 };
    const child = nodes.find((n) => n.id === r.childTable)?.position || { x: 0 };
    const dx = child.x - parent.x;
    const [from, to] = Math.abs(dx) < 340 ? ['right', 'right'] : dx > 0 ? ['right', 'left'] : ['left', 'right'];
    const active = focus && (r.parentTable === focus || r.childTable === focus);
    const dim = focus && !active;
    return {
      id: r.name, type: 'cardinality', source: r.parentTable, target: r.childTable,
      sourceHandle: `${r.parentColumn}-${from}-source`, targetHandle: `${r.childColumn}-${to}-target`,
      data: { parent: r.parentCardinality, child: r.childCardinality, active, dim },
      style: { stroke: active ? '#4b3f8f' : '#9184bd', strokeWidth: active ? 2.5 : 1.6, opacity: dim ? 0.2 : 1 },
      animated: Boolean(active),
    };
  });

  const goTo = useCallback((name) => {
    setFocus(name);
    onSelect(name);
    fitView({ nodes: [{ id: name }], duration: 600, maxZoom: 1.15, padding: 0.4 });
  }, [fitView, onSelect]);

  const showAll = () => { setFocus(null); fitView({ duration: 600, padding: 0.08 }); };
  const reset = () => { setNodes(initial); setFocus(null); setTimeout(() => fitView({ duration: 600, padding: 0.08 }), 60); };

  return (
    <>
      <div className="erd-nav" role="group" aria-label="Jump to table">
        <button className="chip" onClick={showAll}>Fit all</button>
        {schema.tables.map((t) => (
          <button key={t.name} className={`chip${selected === t.name ? ' active' : ''}`} onClick={() => goTo(t.name)}>{t.name}</button>
        ))}
        <button className="chip" onClick={reset}>Reset layout</button>
      </div>
      <div className="erd-canvas">
        <ReactFlow
          nodes={shown} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onNodesChange={onNodesChange}
          onNodeClick={(_, n) => { setFocus(n.id); onSelect(n.id); }} onPaneClick={() => setFocus(null)}
          fitView fitViewOptions={{ padding: 0.08 }} minZoom={0.15} maxZoom={2}
          nodesConnectable={false} edgesFocusable={false} deleteKeyCode={null}
        >
          <Background color="#d8d2e8" gap={22} />
          <Controls showInteractive={false} />
          <MiniMap pannable zoomable nodeColor="#7b6fae" maskColor="rgba(248,244,234,0.7)" />
          <Panel position="top-right" className="erd-legend">
            <span><b className="key pk">PK</b> primary</span><span><b className="key fk">FK</b> foreign</span>
            <span><b className="key uq">UQ</b> unique</span><span><em>?</em> nullable</span>
          </Panel>
        </ReactFlow>
      </div>
    </>
  );
}

export default function Erd(props) {
  return <ReactFlowProvider><Diagram {...props} /></ReactFlowProvider>;
}
