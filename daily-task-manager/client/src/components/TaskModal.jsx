import { useState } from 'react';
import { Dialog } from './Dialog';
import { sanitizeRichText } from '../utils/richText';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';
import { X } from 'lucide-react';

const modules = {
  toolbar: [
    [{ 'header': [1, 2, false] }],
    ['bold', 'italic', 'underline', 'strike'],
    [{'list': 'ordered'}, {'list': 'bullet'}],
    ['link', 'image'],
    ['clean']
  ],
};

const formats = [
  'header',
  'bold', 'italic', 'underline', 'strike',
  'list', 'bullet',
  'link', 'image'
];

export function TaskModal({ onClose, onSave, initialTask, initialDate }) {
  const [content, setContent] = useState(() => sanitizeRichText(initialTask?.text));
  const [title, setTitle] = useState(initialTask?.title || '');
  const [status, setStatus] = useState(initialTask?.status || 'todo');
  const [date, setDate] = useState(initialTask?.date || initialDate);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    if (!title.trim() || !date) return setError('Enter a title and date.');
    const html = sanitizeRichText(content);
    if (new TextEncoder().encode(JSON.stringify({ title, text: html, date, status })).length > 3_900_000) {
      return setError('Task details are too large. Try resizing embedded images.');
    }
    setSaving(true);
    setError('');
    try {
      await onSave(title.trim(), html, status, date);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog label={initialTask ? "Edit task" : "New task"} onClose={() => { if (!saving) onClose(); }}>
      <div className="modal-content">
        <div className="modal-header">
          <h3>{initialTask ? 'Edit Task' : 'New Task'}</h3>
          <button className="close-btn" aria-label="Close task editor" disabled={saving} onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        
        <div style={{ padding: '24px 24px 0', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label htmlFor="task-title" className="form-label" style={{ marginBottom: '6px', display: 'block' }}>Task Title</label>
            <input 
              id="task-title"
              maxLength={250}
              type="text" 
              placeholder="Task Title (Required)" 
              value={title} 
              onChange={(e) => setTitle(e.target.value)}
              className="form-input"
              style={{ width: '100%', fontSize: '16px', fontWeight: 'bold' }}
            />
          </div>
          
          <div>
            <label className="form-label" style={{ marginBottom: '6px', display: 'block' }}>Status</label>
            <select id="task-status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="form-input"
              style={{ width: '100%', height: '42px', appearance: 'auto' }}
            >
              <option value="todo">To Do</option>
              <option value="in-progress">In Progress</option>
              <option value="done">Done</option>
            </select>
          </div>
        </div>

        <label style={{ display: "block", padding: "16px 24px 0" }}>Date <input type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
        <div className="quill-container">
          <ReactQuill 
            theme="snow" 
            value={content} 
            onChange={setContent} 
            modules={modules}
            formats={formats}
            placeholder="Write your task details here... Add images, links, etc."
          />
        </div>

        {error && <p className="request-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button className="secondary-btn" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="primary-btn" onClick={handleSave} disabled={saving}>Save Task</button>
        </div>
      </div>
    </Dialog>
  );
}
