import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/apiClient';
import '../styles/AdminAcademicDesign.css';

function AdminAcademic() {
  const [schools, setSchools] = useState<any[]>([]);
  const [editingSchoolId, setEditingSchoolId] =
  useState<number | null>(null);
  const [editingSchoolName, setEditingSchoolName] = useState('');
  const [schoolBusyId, setSchoolBusyId] =
  useState<number | null>(null);
  const [programs, setPrograms] = useState<any[]>([]);
  const [editingProgramId, setEditingProgramId] =
  useState<number | null>(null);
  const [editingProgramName, setEditingProgramName] = useState('');
  const [editingProgramSchoolId, setEditingProgramSchoolId] = useState('');
  const [programBusyId, setProgramBusyId] =
  useState<number | null>(null);
  const [courses, setCourses] = useState<any[]>([]);
  const [totalAcademicResources, setTotalAcademicResources] = useState<number | null>(null);
  const [schoolName, setSchoolName] = useState('');
  const [schoolId, setSchoolId] = useState('');
  const [programName, setProgramName] = useState('');
  const [programId, setProgramId] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [courseName, setCourseName] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [resTitle, setResTitle] = useState('');
  const [resUrl, setResUrl] = useState('');
  const [resFile, setResFile] = useState<File | null>(null);
  const [resUploading, setResUploading] = useState(false);
  const [courseResources, setCourseResources] = useState<any[]>([]);
  const [academicSearch, setAcademicSearch] = useState('');
  const [filterSchoolId, setFilterSchoolId] = useState('');
  const [filterProgramId, setFilterProgramId] = useState('');

type AcademicList = 'schools' | 'programs' | 'courses' | 'resources';

const PAGE_SIZE = 10;

const [academicPages, setAcademicPages] = useState<
  Record<AcademicList, number>
>({
  schools: 1,
  programs: 1,
  courses: 1,
  resources: 1
});

const resetAcademicPages = () => {
  setAcademicPages({
    schools: 1,
    programs: 1,
    courses: 1,
    resources: 1
  });
};

  const [editingCourseId, setEditingCourseId] = useState<number | null>(null);
  const [editingCourseCode, setEditingCourseCode] = useState('');
  const [editingCourseTitle, setEditingCourseTitle] = useState('');
  const [editingCourseDescription, setEditingCourseDescription] = useState('');
  const [editingCourseProgramId, setEditingCourseProgramId] = useState('');
  const [courseBusy, setCourseBusy] = useState(false);

  useEffect(() => {
    refresh();
  }, []);

  async function refresh() {
    try {
      const sRes = await apiFetch('/api/academic/schools');
      const sJson = await sRes.json();
      setSchools(sJson.schools || []);

      const pRes = await apiFetch('/api/academic/programs');
      const pJson = await pRes.json();
      setPrograms(pJson.programs || []);

      const cRes = await apiFetch('/api/academic/courses');
      const cJson = await cRes.json();
      setCourses(cJson.courses || []);

      try {
        const resourceResponse = await apiFetch('/api/resources');

        if (!resourceResponse.ok) {
          throw new Error('Unable to load resource count');
        }

        const resourceData = await resourceResponse.json();

        setTotalAcademicResources(
          Array.isArray(resourceData.resources)
            ? resourceData.resources.length
            : null
        );
      } catch {
        setTotalAcademicResources(null);
      }

    } catch (err) {
      // ignore network errors for now
      setSchools([]);
      setPrograms([]);
      setCourses([]);
    }
  }

  async function handleAddSchool() {
    if (!schoolName) return;
    try {
      await apiFetch('/api/academic/schools', { method: 'POST', body: JSON.stringify({ name: schoolName }) });
      setSchoolName('');
      await refresh();
    } catch (err) {
      // noop
    }
  }


async function handleUpdateSchool() {
  if (editingSchoolId === null || !editingSchoolName.trim()) {
    alert('Enter a school name.');
    return;
  }

  setSchoolBusyId(editingSchoolId);

  try {
    const response = await apiFetch(
      `/api/academic/schools/${editingSchoolId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          name: editingSchoolName.trim()
        })
      }
    );

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.message || 'Update failed.');
    }

    setEditingSchoolId(null);
    setEditingSchoolName('');
    await refresh();
    alert('School updated successfully.');
  } catch (error) {
    alert(error instanceof Error ? error.message : 'Update failed.');
  } finally {
    setSchoolBusyId(null);
  }
}

async function handleDeleteSchool(id: number, name: string) {
  if (!window.confirm(`Delete "${name}" permanently?`)) {
    return;
  }

  setSchoolBusyId(id);

  try {
    const response = await apiFetch(
      `/api/academic/schools/${id}`,
      { method: 'DELETE' }
    );

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.message || 'Deletion failed.');
    }

    await refresh();
    alert('School deleted successfully.');
  } catch (error) {
    alert(error instanceof Error ? error.message : 'Deletion failed.');
  } finally {
    setSchoolBusyId(null);
  }
}

  async function handleAddProgram() {
    if (!programName || !schoolId) return;
    try {
      await apiFetch('/api/academic/programs', { method: 'POST', body: JSON.stringify({ schoolId, name: programName }) });
      setProgramName('');
      setProgramId('');
      await refresh();
    } catch (err) {
      // noop
    }
  }


async function handleUpdateProgram() {
  if (
    editingProgramId === null ||
    !editingProgramName.trim() ||
    !editingProgramSchoolId
  ) {
    alert('Enter a program name and select a school.');
    return;
  }

  setProgramBusyId(editingProgramId);

  try {
    const response = await apiFetch(
      `/api/academic/programs/${editingProgramId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          name: editingProgramName.trim(),
          schoolId: Number(editingProgramSchoolId)
        })
      }
    );

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(result.message || 'Update failed.');
    }

    setEditingProgramId(null);
    setEditingProgramName('');
    setEditingProgramSchoolId('');

    await refresh();
    alert('Program updated successfully.');
  } catch (error) {
    alert(
      error instanceof Error
        ? error.message
        : 'Unable to update program.'
    );
  } finally {
    setProgramBusyId(null);
  }
}

async function handleDeleteProgram(id: number, name: string) {
  if (!window.confirm(`Delete program "${name}" permanently?`)) {
    return;
  }

  setProgramBusyId(id);

  try {
    const response = await apiFetch(
      `/api/academic/programs/${id}`,
      { method: 'DELETE' }
    );

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(result.message || 'Deletion failed.');
    }

    await refresh();
    alert('Program deleted successfully.');
  } catch (error) {
    alert(
      error instanceof Error
        ? error.message
        : 'Unable to delete program.'
    );
  } finally {
    setProgramBusyId(null);
  }
}

  async function handleAddCourse() {
  if (!programId || !courseCode.trim() || !courseName.trim()) {
    alert('Select a program and enter the course code and name.');
    return;
  }

  try {
    const response = await apiFetch(
      '/api/academic/courses',
      {
        method: 'POST',
        body: JSON.stringify({
          programId: Number(programId),
          code: courseCode.trim().toUpperCase(),
          title: courseName.trim(),
          description: 'Overview coming soon'
        })
      }
    );

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        result.message || `Course creation failed (${response.status}).`
      );
    }

    setCourseCode('');
    setCourseName('');
    setProgramId('');

    await refresh();

    alert('Course added successfully.');

  } catch (error) {
    alert(
      error instanceof Error
        ? error.message
        : 'Unable to create course.'
    );
  }
}

  async function loadCourseResources(courseId: string) {
    if (!courseId) return setCourseResources([]);
    try {
      const res = await apiFetch(`/api/academic/courses/${courseId}/resources`);
      if (res.ok) {
        const json = await res.json();
        setCourseResources(json.resources || []);
      } else {
        setCourseResources([]);
      }
    } catch {
      setCourseResources([]);
    }
  }

async function downloadAcademicResource(resource: any) {
  try {
    const response = await apiFetch(
      `/api/resources/${resource.id}/download`
    );

    if (!response.ok) {
      throw new Error('Unable to download resource.');
    }

    const file = await response.blob();
    const objectUrl = URL.createObjectURL(file);

    const link = document.createElement('a');

    link.href = objectUrl;
    link.download =
      new URL(resource.url).pathname.split('/').pop() ||
      resource.title;

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

  } catch (error) {
    alert(
      error instanceof Error
        ? error.message
        : 'Download failed.'
    );
  }
}


function cancelCourseEdit() {
  setEditingCourseId(null);
  setEditingCourseCode('');
  setEditingCourseTitle('');
  setEditingCourseDescription('');
  setEditingCourseProgramId('');
}

async function handleUpdateCourse() {
  if (
    editingCourseId === null ||
    !editingCourseCode.trim() ||
    !editingCourseTitle.trim() ||
    !editingCourseProgramId
  ) {
    alert('Enter the course code and name, then select a program.');
    return;
  }

  setCourseBusy(true);

  try {
    const response = await apiFetch(
      `/api/academic/courses/${editingCourseId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          code: editingCourseCode.trim().toUpperCase(),
          title: editingCourseTitle.trim(),
          description: editingCourseDescription.trim(),
          programId: Number(editingCourseProgramId)
        })
      }
    );

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(result.message || 'Course update failed.');
    }

    cancelCourseEdit();
    await refresh();
    alert('Course updated successfully.');
  } catch (error) {
    alert(error instanceof Error ? error.message : 'Update failed.');
  } finally {
    setCourseBusy(false);
  }
}

async function handleDeleteCourse(id: number, title: string) {
  if (!window.confirm(
    `Permanently delete "${title}"?\n\n` +
    'Deletion is allowed only when no related records exist.'
  )) {
    return;
  }

  setCourseBusy(true);

  try {
    const response = await apiFetch(
      `/api/academic/courses/${id}`,
      { method: 'DELETE' }
    );

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(result.message || 'Course deletion failed.');
    }

    if (selectedCourseId === String(id)) {
      setSelectedCourseId('');
      setCourseResources([]);
    }

    await refresh();
    alert('Course deleted successfully.');
  } catch (error) {
    alert(error instanceof Error ? error.message : 'Deletion failed.');
  } finally {
    setCourseBusy(false);
  }
}

async function handleAddResource() {
  if (!selectedCourseId || !resTitle.trim()) {
    alert('Select a course and enter the resource title.');
    return;
  }

  if (!resFile && !resUrl.trim()) {
    alert('Select a file or enter a resource URL.');
    return;
  }

  if (resFile && resFile.size > 3 * 1024 * 1024) {
    alert('The maximum file size is 3 MB.');
    return;
  }

  setResUploading(true);

  try {
    let url = resUrl.trim();

    if (resFile) {
      const dataUrl = await new Promise<string>(
        (resolve, reject) => {
          const reader = new FileReader();

          reader.onload = () =>
            resolve(String(reader.result));

          reader.onerror = reject;
          reader.readAsDataURL(resFile);
        }
      );

      const base64 = dataUrl.split(',')[1];

      const uploadResponse = await apiFetch(
        '/api/uploads',
        {
          method: 'POST',
          body: JSON.stringify({
            filename: resFile.name,
            data: base64
          })
        }
      );

      const uploadResult =
        await uploadResponse.json().catch(() => ({}));

      if (!uploadResponse.ok || !uploadResult.url) {
        throw new Error(
          uploadResult.message || 'File upload failed.'
        );
      }

      url = uploadResult.url;
    }

    const resourceType =
      resFile?.name.toLowerCase().endsWith('.pdf') ||
      /\.pdf(?:[?#]|$)/i.test(url)
        ? 'pdf'
        : 'link';

    const response = await apiFetch(
      `/api/academic/courses/${selectedCourseId}/resources`,
      {
        method: 'POST',
        body: JSON.stringify({
          title: resTitle.trim(),
          url,
          resourceType
        })
      }
    );

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        result.message || `Resource creation failed (${response.status}).`
      );
    }

    setResTitle('');
    setResUrl('');
    setResFile(null);

    await loadCourseResources(selectedCourseId);

    alert('Resource added successfully.');

  } catch (error) {
    alert(
      error instanceof Error
        ? error.message
        : 'Unable to add resource.'
    );
  } finally {
    setResUploading(false);
  }
}

  
/* ACADEMIC MANAGEMENT SEARCH AND FILTERS */

const searchText = academicSearch.trim().toLowerCase();

const matchesSearch = (...values: unknown[]) =>
  !searchText ||
  values.some((value) =>
    String(value ?? '').toLowerCase().includes(searchText)
  );

const getProgramSchoolId = (program: any) =>
  String(program.school_id ?? program.schoolId ?? '');

const getCourseProgramId = (course: any) =>
  String(course.program_id ?? course.programId ?? '');

const programsForSelectedSchool = programs.filter((program) =>
  !filterSchoolId ||
  getProgramSchoolId(program) === filterSchoolId
);

const filteredSchools = schools.filter((school) =>
  (!filterSchoolId || String(school.id) === filterSchoolId) &&
  matchesSearch(school.name, school.short_code, school.id)
);

const filteredPrograms = programs.filter((program) =>
  (!filterSchoolId ||
    getProgramSchoolId(program) === filterSchoolId) &&
  (!filterProgramId ||
    String(program.id) === filterProgramId) &&
  matchesSearch(
    program.name,
    program.code,
    schools.find(
      (school) =>
        String(school.id) === getProgramSchoolId(program)
    )?.name
  )
);

const filteredCourses = courses.filter((course) => {
  const linkedProgram = programs.find(
    (program) =>
      String(program.id) === getCourseProgramId(course)
  );

  const schoolMatches =
    !filterSchoolId ||
    (linkedProgram !== undefined &&
      getProgramSchoolId(linkedProgram) === filterSchoolId);

  const programMatches =
    !filterProgramId ||
    getCourseProgramId(course) === filterProgramId;

  return (
    schoolMatches &&
    programMatches &&
    matchesSearch(
      course.code,
      course.title,
      course.name,
      course.description,
      linkedProgram?.name
    )
  );
});

useEffect(() => {
  resetAcademicPages();
}, [academicSearch, filterSchoolId, filterProgramId, selectedCourseId]);
const filteredCourseResources = courseResources.filter((resource) =>
  matchesSearch(
    resource.title,
    resource.resource_type,
    resource.resourceType,
    resource.description,
    resource.url
  )
);


/* ACADEMIC MANAGEMENT DASHBOARD */

const academicStatistics = [
  { label: 'Total Schools', value: schools.length, className: 'schools' },
  { label: 'Total Programs', value: programs.length, className: 'programs' },
  { label: 'Total Courses', value: courses.length, className: 'courses' },
  {
    label: 'Total Resources',
    value: totalAcademicResources ?? '—',
    className: 'resources'
  }
];

const coursesBySchool = schools.map((school) => {
  const schoolPrograms = programs.filter(
    (program) =>
      String(program.school_id ?? program.schoolId) === String(school.id)
  );

  const programIds = new Set(
    schoolPrograms.map((program) => String(program.id))
  );

  const courseCount = courses.filter(
    (course) =>
      programIds.has(
        String(course.program_id ?? course.programId)
      )
  ).length;

  return {
    id: school.id,
    name: school.name,
    count: courseCount
  };
}).sort((a, b) => b.count - a.count);

const maxSchoolCourses = Math.max(
  1,
  ...coursesBySchool.map((school) => school.count)
);



/* ACADEMIC PAGINATION */

function getPageInfo(kind: AcademicList, count: number) {
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));

  const page = Math.min(
    Math.max(1, academicPages[kind]),
    totalPages
  );

  return {
    page,
    totalPages,
    start: (page - 1) * PAGE_SIZE,
    end: Math.min(page * PAGE_SIZE, count)
  };
}

function pageItems<T>(items: T[], kind: AcademicList): T[] {
  const { start, end } = getPageInfo(kind, items.length);
  return items.slice(start, end);
}

function renderAcademicPager(
  kind: AcademicList,
  matching: number,
  total: number
) {
  const { page, totalPages, start, end } =
    getPageInfo(kind, matching);

  return (
    <div className="academic-pagination">
      <span className="academic-pagination-count">
        {matching === 0
          ? `0 of ${total} records`
          : `Showing ${start + 1}–${end} of ${matching} matches`}
        {matching !== total ? ` (${total} total)` : ''}
      </span>

      {totalPages > 1 && (
        <div className="academic-pagination-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={page === 1}
            onClick={() =>
              setAcademicPages((previous) => ({
                ...previous,
                [kind]: Math.max(1, page - 1)
              }))
            }
          >
            Previous
          </button>

          <span>Page {page} of {totalPages}</span>

          <button
            type="button"
            className="button button-secondary"
            disabled={page === totalPages}
            onClick={() =>
              setAcademicPages((previous) => ({
                ...previous,
                [kind]: Math.min(totalPages, page + 1)
              }))
            }
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}

  return (
    <section className="workspace-page academic-admin-page">
      <div className="container workspace-stack">
        <div className="section-block">
          <h2>Academic Management</h2>
          <p className="page-description">Create schools, programs and courses.</p>
        </div>

                
        {/* ACADEMIC MANAGEMENT OVERVIEW */}

        <div className="academic-dashboard">
          <div className="academic-dashboard-heading">
            <h3>Academic Overview</h3>
            <p>Live summary of academic records</p>
          </div>

          <div className="academic-stats-grid">
            {academicStatistics.map((stat) => (
              <div
                key={stat.label}
                className={`academic-stat-card ${stat.className}`}
              >
                <span>{stat.label}</span>
                <strong>{stat.value}</strong>
              </div>
            ))}
          </div>

          <div className="academic-chart-panel">
            <h3>Courses by School</h3>
            <p>Distribution of courses across academic schools</p>

            <div className="academic-chart-list">
              {coursesBySchool.length === 0 ? (
                <p>No schools available.</p>
              ) : (
                coursesBySchool.map((school) => (
                  <div
                    key={school.id}
                    className="academic-chart-row"
                  >
                    <span className="academic-chart-label">
                      {school.name}
                    </span>

                    <div
                      className="academic-chart-track"
                      role="img"
                      aria-label={`${school.name}: ${school.count} courses`}
                    >
                      <div
                        className="academic-chart-bar"
                        style={{
                          width: `${(school.count / maxSchoolCourses) * 100}%`
                        }}
                      />
                    </div>

                    <strong>{school.count}</strong>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="detail-layout">
          <div className="detail-panel">
            <h3>Add School</h3>
            <input placeholder="School name" value={schoolName} onChange={(e) => setSchoolName(e.target.value)} style={{ width: '100%', padding: 8, marginBottom: 8 }} />
            <button className="button button-primary" onClick={handleAddSchool}>Add school</button>

            <h3 style={{ marginTop: 16 }}>Add Program</h3>
            <select value={schoolId} onChange={(e) => setSchoolId(e.target.value)} style={{ width: '100%', padding: 8, marginBottom: 8 }}>
              <option value="">Choose school</option>
              {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <input placeholder="Program name" value={programName} onChange={(e) => setProgramName(e.target.value)} style={{ width: '100%', padding: 8, marginBottom: 8 }} />
            <button className="button button-secondary" onClick={handleAddProgram}>Add program</button>

            <h3 style={{ marginTop: 16 }}>Add Course</h3>
            <select value={programId} onChange={(e) => setProgramId(e.target.value)} style={{ width: '100%', padding: 8, marginBottom: 8 }}>
              <option value="">Choose program</option>
              {programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <input placeholder="Course code" value={courseCode} onChange={(e) => setCourseCode(e.target.value)} style={{ width: '100%', padding: 8, marginBottom: 8 }} />
            <input placeholder="Course name" value={courseName} onChange={(e) => setCourseName(e.target.value)} style={{ width: '100%', padding: 8, marginBottom: 8 }} />
            <button className="button button-primary" onClick={handleAddCourse}>Add course</button>

            <h3 style={{ marginTop: 24 }}>Add Resource to Course</h3>
            <select value={selectedCourseId} onChange={(e) => { setSelectedCourseId(e.target.value); loadCourseResources(e.target.value); }} style={{ width: '100%', padding: 8, marginBottom: 8 }}>
              <option value="">Choose course</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.title || c.name}</option>)}
            </select>
            <input placeholder="Resource title" value={resTitle} onChange={(e) => setResTitle(e.target.value)} style={{ width: '100%', padding: 8, marginBottom: 8 }} />
            <input placeholder="URL (optional if uploading)" value={resUrl} onChange={(e) => setResUrl(e.target.value)} style={{ width: '100%', padding: 8, marginBottom: 8 }} />
            <div style={{ marginBottom: 8 }}>
              <input type="file" onChange={(e) => setResFile(e.target.files && e.target.files[0] ? e.target.files[0] : null)} />
            </div>
            <button className="button button-primary" onClick={handleAddResource} disabled={resUploading}>{resUploading ? 'Uploading…' : 'Add resource'}</button>
          </div>

          <aside className="detail-panel academic-current-data">

<div className="academic-filter-panel">
  <label htmlFor="academic-search">Search academic records</label>

  <input
  id="academic-search"
  type="search"
  placeholder="Search schools, programs, courses..."
  value={academicSearch}
  onChange={(e) => setAcademicSearch(e.target.value)}
  onKeyDown={(e) => {
    if (e.key === 'Enter') e.preventDefault();
  }}
/>

<div className="academic-search-status">
  <span>Searching: {academicSearch || 'All records'}</span>
  <span>
    Results: {filteredSchools.length} schools,{' '}
    {filteredPrograms.length} programs,{' '}
    {filteredCourses.length} courses
  </span>
</div>

  <div className="academic-filter-grid">
    <select
      aria-label="Filter by school"
      value={filterSchoolId}
      onChange={(e) => {
        setFilterSchoolId(e.target.value);
        setFilterProgramId('');
      }}
    >
      <option value="">All schools</option>
      {schools.map((school) => (
        <option key={school.id} value={school.id}>
          {school.name}
        </option>
      ))}
    </select>

    <select
      aria-label="Filter by program"
      value={filterProgramId}
      onChange={(e) => setFilterProgramId(e.target.value)}
    >
      <option value="">All programs</option>
      {programsForSelectedSchool.map((program) => (
        <option key={program.id} value={program.id}>
          {program.name}
        </option>
      ))}
    </select>
  </div>

  <button
    type="button"
    className="button button-secondary academic-clear-filters"
    onClick={() => {
      setAcademicSearch('');
      setFilterSchoolId('');
      setFilterProgramId('');
    }}
  >
    Clear Filters
  </button>
</div>

            <h3>Current data</h3>
            <div className="academic-data-list">
              <div>
                <strong>Schools</strong>
                {renderAcademicPager('schools', filteredSchools.length, schools.length)}
                <ul>
                  
{pageItems(filteredSchools, 'schools').map((s) => (
  <li key={s.id} className="academic-manage-row">
    {editingSchoolId === Number(s.id) ? (
      <div className="academic-edit-form">
        <input
          aria-label="School name"
          value={editingSchoolName}
          onChange={(e) => setEditingSchoolName(e.target.value)}
        />

        <button
          type="button"
          className="button button-primary"
          disabled={schoolBusyId !== null}
          onClick={() => void handleUpdateSchool()}
        >
          Save
        </button>

        <button
          type="button"
          className="button button-secondary"
          onClick={() => setEditingSchoolId(null)}
        >
          Cancel
        </button>
      </div>
    ) : (
      <div className="academic-manage-item">
        <span>{s.name}</span>

        <div className="academic-manage-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={() => {
              setEditingSchoolId(Number(s.id));
              setEditingSchoolName(s.name);
            }}
          >
            Edit
          </button>

          <button
            type="button"
            className="button academic-delete-button"
            disabled={schoolBusyId !== null}
            onClick={() =>
              void handleDeleteSchool(Number(s.id), s.name)
            }
          >
            Delete
          </button>
        </div>
      </div>
    )}
  </li>
))}

                </ul>
              </div>
              <div>
                <strong>Programs</strong>
                {renderAcademicPager('programs', filteredPrograms.length, programs.length)}
                <ul>
                  
{pageItems(filteredPrograms, 'programs').map((p) => (
  <li key={p.id} className="academic-manage-row">
    {editingProgramId === Number(p.id) ? (
      <div className="academic-edit-form">
        <input
          aria-label="Program name"
          value={editingProgramName}
          onChange={(e) => setEditingProgramName(e.target.value)}
        />

        <select
          aria-label="Program school"
          value={editingProgramSchoolId}
          onChange={(e) => setEditingProgramSchoolId(e.target.value)}
        >
          <option value="">Choose school</option>
          {schools.map((school) => (
            <option key={school.id} value={school.id}>
              {school.name}
            </option>
          ))}
        </select>

        <button
          type="button"
          className="button button-primary"
          disabled={programBusyId !== null}
          onClick={() => void handleUpdateProgram()}
        >
          Save
        </button>

        <button
          type="button"
          className="button button-secondary"
          disabled={programBusyId !== null}
          onClick={() => {
            setEditingProgramId(null);
            setEditingProgramName('');
            setEditingProgramSchoolId('');
          }}
        >
          Cancel
        </button>
      </div>
    ) : (
      <div className="academic-manage-item">
        <span>
          <strong>{p.name}</strong>
          {' — '}
          {schools.find(
            (s) => Number(s.id) === Number(p.school_id ?? p.schoolId)
          )?.name || 'Unknown school'}
        </span>

        <div className="academic-manage-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={programBusyId !== null}
            onClick={() => {
              setEditingProgramId(Number(p.id));
              setEditingProgramName(p.name);
              setEditingProgramSchoolId(
                String(p.school_id ?? p.schoolId ?? '')
              );
            }}
          >
            Edit
          </button>

          <button
            type="button"
            className="button academic-delete-button"
            disabled={programBusyId !== null}
            onClick={() =>
              void handleDeleteProgram(Number(p.id), p.name)
            }
          >
            Delete
          </button>
        </div>
      </div>
    )}
  </li>
))}

                </ul>
              </div>
              <div>
                <strong>Courses</strong>
                {renderAcademicPager('courses', filteredCourses.length, courses.length)}
                <ul>
                  
                  {pageItems(filteredCourses, 'courses').map((c) => (
                    <li key={c.id} className="academic-manage-row">
                      {editingCourseId === Number(c.id) ? (
                        <div className="academic-edit-form">
                          <input
                            aria-label="Course code"
                            placeholder="Course code"
                            value={editingCourseCode}
                            onChange={(e) => setEditingCourseCode(e.target.value)}
                          />

                          <input
                            aria-label="Course name"
                            placeholder="Course name"
                            value={editingCourseTitle}
                            onChange={(e) => setEditingCourseTitle(e.target.value)}
                          />

                          <select
                            aria-label="Course program"
                            value={editingCourseProgramId}
                            onChange={(e) => setEditingCourseProgramId(e.target.value)}
                          >
                            <option value="">Choose program</option>
                            {programs.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>

                          <textarea
                            aria-label="Course description"
                            placeholder="Course description"
                            value={editingCourseDescription}
                            onChange={(e) => setEditingCourseDescription(e.target.value)}
                            rows={2}
                          />

                          <button
                            type="button"
                            className="button button-primary"
                            disabled={courseBusy}
                            onClick={() => void handleUpdateCourse()}
                          >
                            Save
                          </button>

                          <button
                            type="button"
                            className="button button-secondary"
                            disabled={courseBusy}
                            onClick={cancelCourseEdit}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="academic-manage-item">
                          <span>
                            <strong>{c.code}</strong> — {c.title}
                          </span>

                          <div className="academic-manage-actions">
                            <button
                              type="button"
                              className="button button-secondary"
                              disabled={courseBusy}
                              onClick={() => {
                                setEditingCourseId(Number(c.id));
                                setEditingCourseCode(c.code || '');
                                setEditingCourseTitle(c.title || '');
                                setEditingCourseDescription(c.description || '');
                                setEditingCourseProgramId(
                                  String(c.program_id ?? c.programId ?? '')
                                );
                              }}
                            >
                              Edit
                            </button>

                            <button
                              type="button"
                              className="button academic-delete-button"
                              disabled={courseBusy}
                              onClick={() =>
                                void handleDeleteCourse(Number(c.id), c.title)
                              }
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  ))}

                </ul>
              </div>
              <div>
                <strong>Course resources</strong>
                {renderAcademicPager(
                  'resources',
                  filteredCourseResources.length,
                  courseResources.length
                )}
                <ul>
                  {pageItems(filteredCourseResources, 'resources').map(r => (
                    <li key={r.id} style={{ marginBottom: 8 }}>
                      <strong>{r.title}</strong>

                      {r.url.includes('.private.blob.vercel-storage.com/') ? (
                        <button
                          type="button"
                          className="button button-secondary button-sm"
                          style={{ marginLeft: 8 }}
                          onClick={() => void downloadAcademicResource(r)}
                        >
                          Download
                        </button>
                      ) : (
                        <a
                          href={r.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ marginLeft: 8 }}
                        >
                          Open
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}

export default AdminAcademic;
