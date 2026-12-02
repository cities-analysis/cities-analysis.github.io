import React, { useEffect, useMemo, useState } from 'react'
import {
    MapContainer,
    TileLayer,
    CircleMarker,
    GeoJSON,
    Tooltip as MapTooltip,
} from 'react-leaflet'
import { Select, Table, Typography, Descriptions, Empty, Input, Tooltip } from 'antd'
import { Bar } from '@ant-design/plots'
import chroma from 'chroma-js'
import Style from './Style'
import { DATA_URL } from '../../constants'
import { convertNumber } from '../../utils/CommonConverter'
import regionsBorders from '../../regionsBorders/allRegions.json'

const { Text } = Typography

export const URL = 'labor'

const gradientColors = ['#0007fd', '#00fbfd', '#00fd06', '#fdf800', '#fd0800']
const getColor = chroma.scale(gradientColors)
const NO_DATA_COLOR = 'rgba(0,0,0,0.35)'

const METRICS = [
    {
        id: 'vacancies',
        short: 'Вакансии',
        title: 'Вакансии (креативные специальности)',
        postfix: 'вак.',
        log: true,
        help: 'число вакансий по 24 креативным специальностям за 2023 г. Цвет на карте — по логарифмической шкале, так как крупнейшие города сильно выделяются.',
    },
    {
        id: 'salary',
        short: 'Медианная заработная плата',
        title: 'Медианная заработная плата',
        postfix: '₽',
        help: 'медианные зарплаты по специальностям, усреднённые по числу вакансий (где зарплата указана).',
    },
    {
        id: 'hhivac',
        short: 'HHIvac',
        title: 'HHIvac — концентрация вакансий по специальностям',
        postfix: '',
        help: 'индекс Херфиндаля — Хиршмана по вакансиям (vacancies): Σ Vᵢ² / (Σ Vᵢ)², где Vᵢ — число вакансий специальности i. От 0 до 1: чем выше, тем сильнее вакансии города сосредоточены в нескольких специальностях.',
    },
    {
        id: 'hhimv',
        short: 'HHImv',
        title: 'HHImv — концентрация оплаты труда по специальностям',
        postfix: '',
        help: 'индекс Херфиндаля — Хиршмана по оплате труда (M·V — медианная зарплата × число вакансий): Σ (Mᵢ·Vᵢ)² / (Σ Mᵢ·Vᵢ)², где Mᵢ — медианная зарплата специальности i. От 0 до 1: чем выше, тем сильнее оплата сосредоточена в нескольких специальностях.',
    },
]

const hasValue = (value) => value !== null && value !== undefined

const format = (value, metric) => {
    if (!hasValue(value)) return 'нет данных'
    return metric.id.startsWith('hhi')
        ? convertNumber(value, { postfix: '', precision: 3, keepFloat: true })
        : convertNumber(value, { postfix: metric.postfix, precision: 0 })
}

const normalize = (value, min, max, isLog) => {
    if (!hasValue(value)) return null
    if (isLog) {
        const lo = Math.log10(Math.max(min, 1))
        const hi = Math.log10(Math.max(max, 1))
        return hi > lo ? (Math.log10(Math.max(value, 1)) - lo) / (hi - lo) : 0
    }
    return max > min ? (value - min) / (max - min) : 0
}

function Labor() {
    const [data, setData] = useState(null)
    const [error, setError] = useState(false)
    const [metricId, setMetricId] = useState('vacancies')
    const [region, setRegion] = useState('all')
    const [selected, setSelected] = useState(null)
    const [search, setSearch] = useState('')

    useEffect(() => {
        fetch(`${DATA_URL}/labor/market.json`)
            .then((res) => {
                if (!res.ok) throw new Error(res.status)
                return res.json()
            })
            .then((json) => {
                setData(json)
                const top = [...json.cities].sort((a, b) => b.vacancies - a.vacancies)[0]
                setSelected(top?.city ?? null)
            })
            .catch(() => setError(true))
    }, [])

    const metric = METRICS.find((m) => m.id === metricId)
    const cities = useMemo(() => data?.cities ?? [], [data])
    const regions = useMemo(() => Array.from(new Set(cities.map((c) => c.region))).sort(), [cities])
    const filtered = useMemo(
        () => cities.filter((c) => region === 'all' || c.region === region),
        [cities, region]
    )
    const searched = useMemo(() => {
        const query = search.trim().toLowerCase()
        return query ? filtered.filter((c) => c.city.toLowerCase().includes(query)) : filtered
    }, [filtered, search])
    const { min, max } = useMemo(() => {
        const values = filtered.map((c) => c[metricId]).filter(hasValue)
        return { min: Math.min(...values), max: Math.max(...values) }
    }, [filtered, metricId])
    const maxVacancies = useMemo(() => Math.max(1, ...filtered.map((c) => c.vacancies)), [filtered])
    const current = cities.find((c) => c.city === selected)

    const columns = [
        { title: 'Город', dataIndex: 'city', sorter: (a, b) => a.city.localeCompare(b.city) },
        { title: 'Регион', dataIndex: 'region', responsive: ['xl'] },
        ...METRICS.map((m) => ({
            title: <Tooltip title={m.help}>{m.short}</Tooltip>,
            dataIndex: m.id,
            align: 'right',
            defaultSortOrder: m.id === 'vacancies' ? 'descend' : undefined,
            sorter: (a, b) => (a[m.id] ?? -Infinity) - (b[m.id] ?? -Infinity),
            render: (value) => format(value, m),
        })),
    ]

    if (error) return <Empty style={Style.page} description='Не удалось загрузить данные' />
    if (!data) return <div style={Style.page}>Загрузка…</div>

    return (
        <div style={Style.page}>
            <div style={Style.description}>
                <Text>Рынок труда креативных специальностей за 2023 г.</Text>
            </div>
            <div style={Style.filters}>
                <Text style={Style.label}>Показатель:</Text>
                <Select
                    style={Style.select}
                    value={metricId}
                    onChange={setMetricId}
                    options={METRICS.map((m) => ({ value: m.id, label: m.title }))}
                />
                <Text style={{ ...Style.label, marginLeft: 24 }}>Регион:</Text>
                <Select
                    style={Style.selectRegion}
                    value={region}
                    onChange={setRegion}
                    options={[
                        { value: 'all', label: 'Все регионы' },
                        ...regions.map((r) => ({ value: r, label: r })),
                    ]}
                />
            </div>
            <div style={Style.description}>
                <Text type='secondary'>
                    Размер круга на карте — число вакансий, цвет — выбранный показатель.
                </Text>
                <ul style={Style.decoding}>
                    {METRICS.map((m) => (
                        <li key={m.id}>
                            <Text strong>{m.short}</Text> — <Text type='secondary'>{m.help}</Text>
                        </li>
                    ))}
                </ul>
            </div>
            <MapContainer
                center={[57, 75]}
                zoom={5}
                style={Style.map}
                maxZoom={12}
                minZoom={3}
                worldCopyJump
            >
                <TileLayer
                    url='https://tile.openstreetmap.org/{z}/{x}/{y}.png'
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                />
                <GeoJSON
                    data={regionsBorders}
                    interactive={false}
                    style={{ color: '#d4380d', weight: 2, opacity: 0.9, fillOpacity: 0 }}
                />
                {filtered
                    .filter((c) => hasValue(c.latitude))
                    .map((c) => {
                        const t = normalize(c[metricId], min, max, metric.log)
                        const color = t === null ? NO_DATA_COLOR : getColor(t).hex()
                        return (
                            <CircleMarker
                                key={c.city}
                                center={[c.latitude, c.longitude]}
                                radius={5 + 20 * Math.sqrt(c.vacancies / maxVacancies)}
                                pathOptions={{
                                    color: c.city === selected ? '#000000' : '#555555',
                                    weight: c.city === selected ? 3 : 1,
                                    fillColor: color,
                                    fillOpacity: 0.75,
                                }}
                                eventHandlers={{ click: () => setSelected(c.city) }}
                            >
                                <MapTooltip>
                                    {c.city}: {format(c[metricId], metric)}
                                </MapTooltip>
                            </CircleMarker>
                        )
                    })}
            </MapContainer>
            <div
                style={{
                    ...Style.legend,
                    backgroundImage: `linear-gradient(to right, ${gradientColors.join()})`,
                }}
            />
            <div style={Style.legendLabels}>
                <span>{Number.isFinite(min) ? format(min, metric) : ''}</span>
                <span>{Number.isFinite(max) ? format(max, metric) : ''}</span>
            </div>
            <div style={Style.columns}>
                <div style={Style.ranking}>
                    <h3 style={Style.cardTitle}>Города</h3>
                    <Input.Search
                        allowClear
                        placeholder='Найти город'
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        style={Style.search}
                    />
                    <Table
                        size='small'
                        rowKey='city'
                        dataSource={searched}
                        columns={columns}
                        pagination={{ pageSize: 10, showSizeChanger: false }}
                        onRow={(row) => ({
                            onClick: () => setSelected(row.city),
                            style: { cursor: 'pointer' },
                        })}
                        rowClassName={(row) =>
                            row.city === selected ? 'ant-table-row-selected' : ''
                        }
                    />
                </div>
                <div style={Style.card}>
                    {current ? (
                        <>
                            <h3 style={Style.cardTitle}>
                                {current.city} <Text type='secondary'>{current.region}</Text>
                            </h3>
                            <Descriptions size='small' column={2} bordered>
                                {METRICS.map((m) => (
                                    <Descriptions.Item key={m.id} label={m.title.split(' — ')[0]}>
                                        {format(current[m.id], m)}
                                    </Descriptions.Item>
                                ))}
                            </Descriptions>
                            <Bar
                                data={current.specialties}
                                xField='vacancies'
                                yField='name'
                                height={Math.max(160, current.specialties.length * 28)}
                                meta={{
                                    vacancies: { alias: 'Вакансий' },
                                    name: { alias: 'Специальность' },
                                }}
                                label={{ position: 'right' }}
                                yAxis={{ label: { autoHide: false, autoEllipsis: false } }}
                            />
                            <Table
                                size='small'
                                rowKey='name'
                                dataSource={current.specialties}
                                pagination={false}
                                scroll={{ x: true }}
                                columns={[
                                    { title: 'Специальность', dataIndex: 'name' },
                                    { title: 'Вакансий', dataIndex: 'vacancies', align: 'right' },
                                    {
                                        title: 'Медианная зарплата',
                                        dataIndex: 'salary',
                                        align: 'right',
                                        render: (v) => format(v, METRICS[1]),
                                    },
                                    {
                                        title: 'Опыт, лет',
                                        dataIndex: 'experience',
                                        align: 'center',
                                    },
                                    { title: 'График', dataIndex: 'schedule' },
                                    { title: 'Крупнейший работодатель', dataIndex: 'employer' },
                                ]}
                            />
                        </>
                    ) : (
                        <Empty description='Выберите город на карте или в таблице' />
                    )}
                </div>
            </div>
        </div>
    )
}

export default Labor
