import { useState, useEffect, useRef } from 'react';
import {
  DndContext,
  closestCorners,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragOverlay,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { SortableTask } from './SortableTask';
import { DroppableColumn } from './DroppableColumn';
import { TaskModal } from './TaskModal';
import { AiAssistantModal } from './AiAssistantModal';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { apiFetch } from '../utils/api';

const COLUMNS = [
  { id: 'todo', title: 'To Do' },
  { id: 'in-progress', title: 'In Progress' },
  { id: 'done', title: 'Done' }
];

function dateKey(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part, index) => String(part).padStart(index ? 2 : 4, '0')).join('-');
}

function TaskBoard() {
  const [currentDate, setCurrentDate] = useState(() => dateKey(new Date()));
  const [taskData, setTaskData] = useState({ date: '', tasks: [] });
  const [activeTask, setActiveTask] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [activeColumnTab, setActiveColumnTab] = useState('todo');
  const [selectedAiTask, setSelectedAiTask] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadVersion, retryLoad] = useState(0);
  const requestInProgress = useRef(false);
  const tasks = taskData.date === currentDate ? taskData.tasks : [];

  useEffect(() => {
    const controller = new AbortController();
    apiFetch('/api/tasks?view=board&date=' + currentDate, { signal: controller.signal })
      .then(response => response.json())
      .then(items => {
        if (!controller.signal.aborted) setTaskData({ date: currentDate, tasks: items });
      })
      .catch(loadError => { if (!controller.signal.aborted) setError(loadError.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [currentDate, loadVersion]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  function patchTasks(update) {
    setTaskData(previous => previous.date === currentDate ? { ...previous, tasks: update(previous.tasks) } : previous);
  }

  function selectDate(date) {
    if (!date || date === currentDate) return;
    setError('');
    setLoading(true);
    setSelectedAiTask(null);
    setCurrentDate(date);
  }

  function handleDateChange(days) {
    const date = new Date(currentDate + 'T12:00:00');
    date.setDate(date.getDate() + days);
    selectDate(dateKey(date));
  }

  async function handleOpenAiModal(task) {
    try {
      const response = await apiFetch('/api/tasks/' + task.id);
      setSelectedAiTask(await response.json());
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function handleUpdateTaskText(id, fields) {
    const response = await apiFetch('/api/tasks/' + id, { method: 'PUT', body: JSON.stringify(fields) });
    const updated = await response.json();
    patchTasks(items => items.map(item => item.id === id ? updated : item));
    setSelectedAiTask(updated);
  }

  async function handleSaveTask(title, text, status, date) {
    const response = await apiFetch('/api/tasks', { method: 'POST', body: JSON.stringify({ title, text, status, date }) });
    const created = await response.json();
    if (date === currentDate) patchTasks(items => [...items, created]);
    else selectDate(date);
    setIsModalOpen(false);
  }

  async function handleDeleteTask(id) {
    try {
      await apiFetch('/api/tasks/' + id, { method: 'DELETE' });
      patchTasks(items => items.filter(task => task.id !== id));
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  const columnItems = status => tasks.filter(task => task.status === status).sort((a, b) => a.sort_order - b.sort_order);

  async function handleDragEnd({ active, over }) {
    setActiveTask(null);
    if (!over || active.id === over.id || requestInProgress.current) return;
    const dragged = tasks.find(task => task.id === active.id);
    const target = tasks.find(task => task.id === over.id);
    const status = target ? target.status : over.id;
    if (!dragged || !COLUMNS.some(column => column.id === status)) return;

    let ordered = columnItems(status);
    if (dragged.status === status) {
      if (!target) return;
      ordered = arrayMove(ordered, ordered.findIndex(task => task.id === dragged.id), ordered.findIndex(task => task.id === target.id));
    } else {
      const index = target ? ordered.findIndex(task => task.id === target.id) : ordered.length;
      ordered.splice(index, 0, dragged);
    }
    const updates = ordered.map((task, sort_order) => ({ id: task.id, status, sort_order }));
    const changes = new Map(updates.map(update => [update.id, update]));
    requestInProgress.current = true;
    setError('');
    try {
      await apiFetch('/api/tasks/batch', { method: 'POST', body: JSON.stringify({ updates }) });
      patchTasks(items => items.map(task => changes.has(task.id) ? { ...task, ...changes.get(task.id) } : task));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      requestInProgress.current = false;
    }
  }
  return (
    <>
      <div className="top-header">
        <h1 style={{ fontSize: '20px', fontWeight: 600 }}>Daily Dashboard</h1>
        <div className="date-navigation">
          <button aria-label="Previous day" className="date-btn" onClick={() => handleDateChange(-1)}><ChevronLeft size={20} /></button>
          <input aria-label="Board date" className="form-input" type="date" value={currentDate} onChange={event => selectDate(event.target.value)} />
          <button aria-label="Next day" className="date-btn" onClick={() => handleDateChange(1)}><ChevronRight size={20} /></button>
        </div>
      </div>
      {loading && <p role="status">Loading tasks…</p>}
      {error && <div className="request-error" role="alert">{error} <button onClick={() => { setError(''); setLoading(true); retryLoad(version => version + 1); }}>Reload tasks</button></div>}
      {/* Mobile Column switcher tabs */}
      <div className="mobile-column-tabs">
        {COLUMNS.map(col => {
          const count = tasks.filter(t => t.status === col.id).length;
          return (
            <button
              key={col.id}
              className={`mobile-tab-btn ${activeColumnTab === col.id ? 'active' : ''}`}
              onClick={() => setActiveColumnTab(col.id)}
            >
              <div className={`status-dot ${col.id}`}></div>
              <span>{col.title}</span>
              <span className="tab-count">{count}</span>
            </button>
          );
        })}
      </div>

      <DndContext 
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={({ active }) => setActiveTask(tasks.find(task => task.id === active.id))}
        onDragCancel={() => setActiveTask(null)}
        onDragEnd={handleDragEnd}
      >
        <div className="board-container">
          {COLUMNS.map(col => {
            const columnTasks = columnItems(col.id);

            return (
              <div key={col.id} className={`column ${activeColumnTab === col.id ? 'mobile-active' : ''}`}>
                <div className="column-header">
                  <div className="column-header-title">
                    <div className={`status-dot ${col.id}`}></div>
                    {col.title}
                  </div>
                  <span style={{ color: 'var(--text-muted)', fontSize: '14px' }}>
                    {columnTasks.length}
                  </span>
                </div>

                {/* Drop zone for empty column */}
                <SortableContext 
                  id={col.id}
                  items={columnTasks.map(t => t.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <DroppableColumn id={col.id}>
                    {columnTasks.map(task => (
                      <SortableTask 
                        key={task.id} 
                        id={task.id} 
                        task={task} 
                        onDelete={handleDeleteTask} 
                        onAiClick={handleOpenAiModal} 
                      />
                    ))}
                  </DroppableColumn>
                </SortableContext>

                {col.id === 'todo' && (
                  <button className="add-task-btn" aria-label="Add task" onClick={() => setIsModalOpen(true)} disabled={loading}>
                    <Plus size={16} /> Add Task
                  </button>
                )}
              </div>
            );
          })}
        </div>
        
        {/* Render the dragged item outside of any scrollable container */}
        <DragOverlay>
          {activeTask ? (
            <div className="task-card" style={{ opacity: 1, cursor: 'grabbing', boxShadow: 'var(--shadow-lg)' }}>
              <div className="task-text" style={{ fontWeight: 600, fontSize: '15px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                {activeTask.title || 'Untitled'}
              </div>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {/* Floating Action Button for Mobile */}
      <button className="mobile-fab" aria-label="Add task" onClick={() => setIsModalOpen(true)} disabled={loading}>
        <Plus size={24} />
      </button>

      {selectedAiTask && (
        <AiAssistantModal
          isOpen
          onClose={() => {
            setSelectedAiTask(null);
          }}
          task={selectedAiTask}
          onUpdateTask={handleUpdateTaskText}
        />
      )}

      {isModalOpen && <TaskModal initialDate={currentDate}
        onClose={() => setIsModalOpen(false)} 
        onSave={handleSaveTask}
      />}
    </>
  );
}

export default TaskBoard;
