import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import {
  InspectionForm,
  buildInitialForm,
  fetchInspectionCategories,
  getNextInspectionNumbers,
  normalizeInspection,
  prepareFormForRole,
  toDbPayload,
  updateFormByField,
} from "./Inspections";

export default function AddInspection() {
  const { profile } = useAuth();
  const [form, setForm] = useState(() => buildInitialForm(profile));
  const [categories, setCategories] = useState([]);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lastCreated, setLastCreated] = useState(null);

  useEffect(() => {
    if (!profile?.id) return;
    setForm(buildInitialForm(profile));
    loadCategories();
  }, [profile?.id, profile?.role, profile?.district]);

  async function loadCategories() {
    setLoadingCategories(true);
    try {
      setCategories(await fetchInspectionCategories(profile));
    } catch (error) {
      console.error("Categories loading error:", error);
      alert(error.message || String(error));
    } finally {
      setLoadingCategories(false);
    }
  }

  function handleFormChange(name, value) {
    updateFormByField(setForm, categories, name, value);
  }

  async function addInspection(event) {
    event.preventDefault();
    setSaving(true);
    try {
      const normalized = prepareFormForRole(form, profile);

      if (!normalized.categoryKey || !normalized.categoryNo) {
        throw new Error("Выберите категорию из выпадающего списка.");
      }

      const nextNumbers = await getNextInspectionNumbers(normalized);
      normalized.excelGlobalNumber = String(nextNumbers.excelGlobalNumber);
      normalized.excelCategoryNumber = String(nextNumbers.excelCategoryNumber);

      const payload = toDbPayload(normalized, profile);
      const { data, error } = await supabase.from("inspections").insert(payload).select("*").single();
      if (error) throw error;

      const created = normalizeInspection(data);
      setLastCreated(created);
      setForm(buildInitialForm(profile));
      await loadCategories();
      alert(`Строка добавлена. Сквозной №: ${created.excelGlobalNumber}, № п/п: ${created.excelCategoryNumber}`);
    } catch (error) {
      alert(error.message || String(error));
    } finally {
      setSaving(false);
    }
  }

  if (!profile) return <div>Загрузка...</div>;

  return (
    <div className="additionPage officialPage">
      <div className="sectionHeader additionHero">
        <div>
          <h1>Добавление новой строки</h1>
          <p>Заполните данные объекта. Сквозная нумерация и № п/п создаются автоматически после сохранения.</p>
        </div>
        <div className="additionHeroActions">
          <button className="secondaryButton" type="button" onClick={loadCategories} disabled={loadingCategories}>
            {loadingCategories ? "Загрузка категорий..." : "Обновить категории"}
          </button>
          <Link className="primaryLinkButton" to="/inspections">Открыть таблицу</Link>
        </div>
      </div>

      {lastCreated && (
        <div className="successNotice">
          <div>
            <b>Последняя добавленная строка сохранена</b>
            <span>Сквозной № {lastCreated.excelGlobalNumber || "—"}, № п/п {lastCreated.excelCategoryNumber || "—"}</span>
          </div>
          <Link to="/inspections">Посмотреть в моих записях</Link>
        </div>
      )}

      <div className="card officialCard additionFormCard">
        <div className="cardTitleBlock additionTitleBlock">
          <div>
            <h2>Данные объекта контроля</h2>
            <p>Поля категории можно искать: нажмите на список и введите номер, например 12.</p>
          </div>
          <span className="badge green">Новая запись</span>
        </div>

        <InspectionForm
          form={form}
          profile={profile}
          categories={categories}
          onChange={handleFormChange}
          onSubmit={addInspection}
          saving={saving}
          submitText="Добавить строку"
          loadingCategories={loadingCategories}
        />
      </div>
    </div>
  );
}
