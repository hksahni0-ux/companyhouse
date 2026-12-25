import React from 'react';

// Dumb step-row editor shared by CampaignStepsEditor (editing an existing
// campaign) and ImportCsvWizard (building a new one before it exists).
export default function StepsFieldList({ steps, templates, onChange }) {
  const addStep = () => {
    onChange([...steps, { templateId: templates[0]?.id || '', delayDays: steps.length === 0 ? 0 : 3 }]);
  };

  const updateStep = (index, patch) => {
    onChange(steps.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  };

  const removeStep = (index) => {
    onChange(steps.filter((_, i) => i !== index));
  };

  if (templates.length === 0) {
    return <p className="modal-copy">Create at least one template before configuring follow-up steps.</p>;
  }

  return (
    <div>
      <p className="modal-copy">
        Step 1 sends this many days after a contact is added; each later step sends that many days after the
        previous step went out.
      </p>

      {steps.map((step, i) => (
        <div className="step-row" key={i}>
          <div className="field">
            <label>Step {i + 1} template</label>
            <select value={step.templateId} onChange={(e) => updateStep(i, { templateId: e.target.value })}>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div className="field field-small">
            <label>{i === 0 ? 'Days after added' : 'Days after previous step'}</label>
            <input
              type="number"
              min="0"
              value={step.delayDays}
              onChange={(e) => updateStep(i, { delayDays: Math.max(0, Number(e.target.value) || 0) })}
            />
          </div>
          <button className="btn btn-ghost btn-small" onClick={() => removeStep(i)}>Remove</button>
        </div>
      ))}

      <button className="btn btn-ghost btn-small" onClick={addStep}>Add step</button>
    </div>
  );
}
