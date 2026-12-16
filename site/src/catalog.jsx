import {t,localPath} from './locale.mjs'
import React, {useMemo,useState} from 'react'
import homeZh from '../../content/zh-CN/home.json'
import homeEn from '../../content/en/home.json'
import {StudyLinks} from './study.mjs'
import {resources,areas,types,allLessons,learnLink,Icon,Header,Footer,useLearning,useTitle} from './ui'
import {progress,lessonState,durationLabel} from './video.mjs'

const home=t(homeZh,homeEn)

function Cover({ course }) {
  return <div className="course-cover"><img src={course.cover} alt="" loading="lazy" /><span className="cover-title" aria-hidden="true">{course.title}</span><span className="type-badge"><Icon name={course.type === 'Recorded webinar' ? 'video' : course.type === 'Article' ? 'file' : 'course'} />{types[course.type]}</span></div>;
}

function CourseCard({ course, featured = false }) {
  const Title = featured ? 'h3' : 'h2';
  return <a className={`course-card${featured ? ' featured-card' : ''}`} href={course.kind === 'article' ? learnLink(course, allLessons(course)[0]) : localPath(`/course/${course.slug}`)}>
    <Cover course={course} /><div className="card-copy"><Title>{course.title}</Title><p>{course.description}</p>{!featured && <><div className="card-meta"><span className="area-tag"><Icon name="tag" />{areas[course.area]}</span>{course.kind !== 'article' && <span className="lesson-number">{course.lessonCount}{t(' 节',' lessons')}</span>}</div>{typeof course.rating === 'number' && course.rating > 0 && <span className="rating" aria-label={t(`原站显示：${Math.round(course.rating / 20)} 星`,`Original rating: ${Math.round(course.rating / 20)} stars`)}>{Array.from({ length: Math.round(course.rating / 20) }, (_, i) => <Icon name="star" key={i} />)}</span>}</>}</div>{!featured && <span className="row-arrow"><Icon name="right" /></span>}
  </a>;
}

export function Home() {
  useTitle(t('Grok 大学 · 中文课程','Grok University · Independent courses'),true)
  return <><Header /><main className="home-page" id="main-content">
    <section className="home-hero"><h1>{home.title}</h1><p>{home.description}</p><StudyLinks/></section>
    {home.sections.map(section => <section className="home-group" key={section.route} aria-labelledby={`home-${section.route}`}>
      <div className="home-group-heading"><h2 id={`home-${section.route}`}>{section.title}</h2><a className="view-all-link" href={localPath(`/catalog/${section.route}`)} aria-label={t(`查看${section.title}全部资源`,`View all ${section.title} resources`)}>{t('查看全部','View all')}</a></div>
      <div className="home-grid">{section.resources.map(slug => <CourseCard key={slug} course={resources.find(course => course.slug === slug)} featured />)}</div>
    </section>)}
  </main><Footer /></>;
}

export function Catalog({ initialArea = 'all' }) {
  const [area, setArea] = useState(initialArea);
  const [type, setType] = useState('all');
  const [sort, setSort] = useState('source');
  const [query,setQuery] = useState('')
  const shown = useMemo(() => {
    const list = resources.filter(x => [x.title,x.description,...x.lessons.map(l=>l.title)].join(' ').toLowerCase().includes(query.trim().toLowerCase()) && (area === 'all' || x.area === area) && (type === 'all' || x.type === type));
    if (sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title, t('zh-CN','en')));
    if (sort === 'updated') list.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    return list;
  }, [area, type, sort, query]);
  useTitle(areas[initialArea]?areas[initialArea]+t('课程目录',' catalog'):t('课程目录','Catalog'))
  return <><Header /><main className="catalog-page">
    <div className="catalog-heading"><h1>{t('课程目录','Catalog')}</h1><p>{t('浏览全部 Grok 大学课程与学习资料。','Browse all courses and resources from Grok University.')}</p></div>
    <div className="catalog-controls">
      <div className="area-filters" role="group" aria-label={t('按主题筛选','Filter by topic')}>
        {[['all', t('全部','All')], ...Object.entries(areas)].map(([value, label]) => <button key={value} onClick={() => setArea(value)} aria-pressed={area === value}>{label}<span>({value === 'all' ? resources.length : resources.filter(x => x.area === value).length})</span></button>)}
      </div>
      <div className="select-filters"><input className="course-search" type="search" aria-label={t('搜索课程或章节','Search courses or lessons')} placeholder={t('搜索课程或章节','Search courses or lessons')} value={query} onChange={e=>setQuery(e.target.value)} /><label><span className="sr-only">{t('资料类型','Resource type')}</span><select aria-label={t('资料类型','Resource type')} value={type} onChange={e => setType(e.target.value)}><option value="all">{t('全部类型','All types')}</option>{Object.entries(types).map(([v, label]) => <option value={v} key={v}>{label}</option>)}</select></label>
        <label><span className="sr-only">{t('排序方式','Sort by')}</span><select aria-label={t('排序方式','Sort by')} value={sort} onChange={e => setSort(e.target.value)}><option value="source">{t('默认顺序','Default order')}</option><option value="updated">{t('最近更新','Recently updated')}</option><option value="title">{t('课程标题','Course title')}</option></select></label></div>
    </div>
    <p className="result-count" aria-live="polite">{t('共 ','')}{shown.length}{t(' 项学习资源',' resources')}</p>
    <div className="course-grid">{shown.map(course => <CourseCard key={course.slug} course={course} />)}</div>
    {!shown.length && <div className="empty-state"><h2>{t('没有符合条件的课程','No matching courses')}</h2><p>{t('试试其他主题或资料类型。','Try a different topic or resource type.')}</p><button className="button" onClick={() => { setArea('all'); setType('all'); setQuery(''); }}>{t('清除筛选','Clear filters')}</button></div>}
    <p className="catalog-end">{t('已显示 ','Showing ')}{shown.length}{t(' 项，共 ',' of ')}{resources.length}{t(' 项资源。',' resources.')}</p>
  </main><Footer /></>;
}

function SyllabusItem({course,lesson,rows,playback}) {
  const {primary,done,view,point,listening}=lessonState(lesson,rows,playback)
  const status=point?(listening?t('听到 ','Listen from '):view==='clip'?t('演示 ','Demo '):t('看到 ','Resume at '))+point:
    done?t('已完成','Completed'):primary?durationLabel(primary):
    lesson.kind==='guide'?t('本站整理','Study guide'):lesson.kind==='quiz'?t('本站编写','Practice quiz'):rows[lesson.id]?t('学习中','In progress'):''
  return <li><a href={learnLink(course,lesson,view)}><span>{lesson.title}</span>
    <small>{status}</small><Icon name="right" /></a></li>
}

export function Detail({course}) {
  const {rows,user,playback}=useLearning()
  const {recent,resume,total,count,view,point}=progress(course,rows,playback)
  const replay=course.type==='Recorded webinar'
  useTitle(course.title)
  return <><Header /><main className="detail-page">
    <a className="back-link" href={localPath('/catalog')}><Icon name="left" />{t('返回课程目录','Back to catalog')}</a>
    <div className="detail-heading"><h1>{course.title}</h1><p>{course.description}</p>
      <div className="detail-tags"><span>{types[course.type]}</span><span>{course.lessonCount}{t(' 节',' lessons')}</span><span>{areas[course.area]}</span></div>
    </div>
    <div className="detail-layout"><div className="detail-main">
      {course.detailImage && <img className="detail-art" src={course.detailImage} alt="" />}
      {course.overview && <p className="overview-copy">{course.overview}</p>}
      {course.outcomes.length>0&&<section className="outcomes"><h2>{t('你将学到什么','What you’ll learn')}</h2><ul>{course.outcomes.map(text=><li key={text}>{text}</li>)}</ul></section>}
      <section className="syllabus"><h2>{t('课程内容','Course contents')}</h2>{course.sections.map(group=><div key={group.id} className="syllabus-section">
        <h3>{group.title}</h3><ol>{group.lessons.map(l=>
          <SyllabusItem key={l.id} course={course} lesson={l} rows={rows} playback={playback}/>
        )}</ol></div>)}</section>
    </div><aside className="course-aside">
      <a className="button primary" href={learnLink(course,resume,view)}>
        {point?t('从 ','Resume at ')+point+t(' 继续',''):recent?count===total?t('回顾课程','Review course'):t('继续学习','Continue learning'):replay?t('观看录像','Watch recording'):t('开始学习','Get started')} <Icon name="right" /></a>
      {user ? <p className="muted">{t('已完成 ','Completed ')}{count} / {total}</p> :
        <p className="muted"><a href={localPath('/account/login')+'?from='+encodeURIComponent('/course/'+course.slug)} className="under">{t('登录','Sign in')}</a>{t('后可跨设备同步进度',' to sync progress across devices.')}</p>}
      {course.audience&&<section><h2>{t('适合谁学习','Who it’s for')}</h2><p>{course.audience}</p></section>}
      {course.badge && <section><h2>{t('课程自测','Practice quiz')}</h2><p>{t('学完可以做 5 道本站编写的中文练习，查看逐题解析。自测成绩仅供学习参考，不发放原站徽章。','Try five questions written for this site and review the explanations. Your practice score doesn’t earn an official badge.')}</p></section>}
      <a href={course.source} target="_blank" rel="noreferrer" className="source-link">{t('查看原站课程 ','View original courses ')}<Icon name="right" /></a>
    </aside></div>
  </main><Footer /></>
}
