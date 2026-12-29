let detailsRevision = 0
let navigationRequest = 0
let detailHistory = []

function invalidateDetails() {
    detailsRevision++
    navigationRequest++
    detailHistory = []
}

function readable(value) {
    return (value || '').replaceAll('-', ' ').replace(/^./, letter => letter.toUpperCase())
}

const methodLabels = {
    walk: 'Caminhando', grass: 'Grama', 'old-rod': 'Vara antiga', 'good-rod': 'Vara boa',
    'super-rod': 'Vara excelente', surf: 'Surf', 'rock-smash': 'Quebra-rochas',
    cave: 'Caverna', gift: 'Presente', 'headbutt': 'Cabeçada', 'dark-grass': 'Grama escura',
    'in-the-water': 'Na água', 'underwater': 'Subaquático',
    'level-up': 'Subir de nível', trade: 'Troca', 'use-item': 'Usar item',
    shed: 'Condição especial', 'spin': 'Girar', 'tower-of-darkness': 'Torre das Trevas',
    'tower-of-waters': 'Torre das Águas', 'three-critical-hits': 'Três acertos críticos',
    'take-damage': 'Receber dano', 'agile-style-move': 'Golpe ágil',
    'strong-style-move': 'Golpe forte'
}

function methodName(name) {
    return methodLabels[name] || readable(name)
}

function makeDetailSection(title, description) {
    const section = makeElement('section', 'extra-section')
    section.append(makeElement('h3', '', title), makeElement('p', 'section-note', description))
    const content = makeElement('div', 'section-content')
    const loading = makeElement('p', 'section-loading', 'Carregando…')
    loading.setAttribute('role', 'status')
    content.append(loading)
    section.append(content)
    return { section, content }
}

function fillSection(content, revision, load, render) {
    const run = async () => {
        content.replaceChildren(makeElement('p', 'section-loading', 'Carregando…'))
        try {
            const data = await load()
            if (revision !== detailsRevision) return
            content.replaceChildren()
            render(content, data)
        } catch (error) {
            if (revision !== detailsRevision) return
            const retry = makeElement('button', 'secondary-button', 'Tentar novamente')
            retry.type = 'button'
            retry.addEventListener('click', run)
            content.replaceChildren(makeElement('p', 'section-note', 'Não foi possível carregar estes dados.'), retry)
        }
    }
    run()
}

function renderEncounters(container, encounters, species) {
    const versions = new Map()
    for (const area of encounters) {
        for (const version of area.version_details) {
            if (!versions.has(version.version.name)) versions.set(version.version.name, [])
            versions.get(version.version.name).push({
                area: area.location_area.name,
                methods: version.encounter_details
            })
        }
    }
    if (!versions.size) {
        const evolved = species?.evolves_from_species
        container.append(makeElement('p', 'empty-note', evolved
            ? 'Sem encontros selvagens registrados. Esta espécie evolui de ' + readable(evolved.name) + '.'
            : 'Sem encontros selvagens registrados. Pode ser obtido como inicial, presente, evento ou por outro método específico do jogo.'))
        return
    }
    const label = makeElement('label', 'version-select')
    label.append(makeElement('span', '', 'Versão do jogo'))
    const select = makeElement('select')
    for (const version of [...versions.keys()].sort()) select.add(new Option(readable(version), version))
    label.append(select)
    const list = makeElement('ul', 'encounter-list')
    const display = () => {
        list.replaceChildren()
        for (const encounter of versions.get(select.value) || []) {
            const item = makeElement('li', 'encounter-item')
            item.append(makeElement('strong', '', readable(encounter.area)))
            const methods = [...new Set(encounter.methods.map(detail => {
                const levels = detail.min_level === detail.max_level
                    ? 'Nv. ' + detail.min_level : 'Nv. ' + detail.min_level + '–' + detail.max_level
                const conditions = detail.condition_values.map(value => readable(value.name)).join(', ')
                return methodName(detail.method.name) + ' · ' + levels +
                    (conditions ? ' · ' + conditions : '')
            }))]
            item.append(makeElement('span', 'section-note', methods.join(' / ')))
            list.append(item)
        }
    }
    select.addEventListener('change', display)
    container.append(label, list)
    display()
}

function calculateDefenses(types) {
    const multipliers = new Map(Object.keys(typeLabels).map(type => [type, 1]))
    for (const type of types) {
        const relations = type.damage_relations
        for (const [key, factor] of [
            ['double_damage_from', 2], ['half_damage_from', .5], ['no_damage_from', 0]
        ]) {
            for (const attack of relations[key] || []) {
                if (multipliers.has(attack.name)) {
                    multipliers.set(attack.name, multipliers.get(attack.name) * factor)
                }
            }
        }
    }
    return multipliers
}

function renderDefenses(container, types) {
    const multipliers = calculateDefenses(types)
    const groups = [
        [4, 'Fraqueza extrema'], [2, 'Fraqueza'], [.5, 'Resistência'],
        [.25, 'Resistência forte'], [0, 'Imunidade']
    ]
    let found = false
    for (const [factor, label] of groups) {
        const attacks = [...multipliers].filter(([, value]) => value === factor)
        if (!attacks.length) continue
        found = true
        const row = makeElement('div', 'defense-row')
        row.append(makeElement('strong', '', label + ' · ' + factor + '×'))
        const badges = makeElement('div', 'dialog-types')
        attacks.forEach(([type]) => badges.append(makeElement('span', 'type ' + type, labelType(type))))
        row.append(badges)
        container.append(row)
    }
    if (!found) container.append(makeElement('p', 'empty-note', 'Todos os tipos causam dano neutro.'))
}

function evolutionMethod(detail) {
    const parts = []
    if (detail.trigger?.name) parts.push(methodName(detail.trigger.name))
    if (detail.min_level != null) parts.push('Nv. ' + detail.min_level)
    if (detail.item) parts.push(readable(detail.item.name))
    if (detail.held_item) parts.push('Segurar ' + readable(detail.held_item.name))
    if (detail.min_happiness != null) parts.push('Amizade ≥ ' + detail.min_happiness)
    if (detail.min_beauty != null) parts.push('Beleza ≥ ' + detail.min_beauty)
    if (detail.min_affection != null) parts.push('Afeto ≥ ' + detail.min_affection)
    if (detail.time_of_day) parts.push('Horário: ' + readable(detail.time_of_day))
    if (detail.location) parts.push('Local: ' + readable(detail.location.name))
    if (detail.known_move) parts.push('Golpe: ' + readable(detail.known_move.name))
    if (detail.known_move_type) parts.push('Tipo de golpe: ' + labelType(detail.known_move_type.name))
    if (detail.party_species) parts.push('Na equipe: ' + readable(detail.party_species.name))
    if (detail.party_type) parts.push('Tipo na equipe: ' + labelType(detail.party_type.name))
    if (detail.trade_species) parts.push('Troca com ' + readable(detail.trade_species.name))
    if (detail.relative_physical_stats != null) {
        parts.push(['Defesa maior que ataque', 'Ataque igual à defesa', 'Ataque maior que defesa'][detail.relative_physical_stats + 1])
    }
    if (detail.gender != null) parts.push(detail.gender === 1 ? 'Fêmea' : 'Macho')
    if (detail.needs_overworld_rain) parts.push('Chuva')
    if (detail.turn_upside_down) parts.push('Dispositivo invertido')
    return parts.join(' · ') || 'Condição não informada'
}

async function navigateToSpecies(url) {
    const request = ++navigationRequest
    const revision = detailsRevision
    const status = document.getElementById('navigationStatus')
    if (status) status.textContent = 'Abrindo evolução…'
    try {
        const species = await pokeApi.getSpecies(url)
        const entry = species.varieties.find(variety => variety.is_default)?.pokemon
        if (!entry) throw new Error('Variedade padrão indisponível')
        const pokemon = await pokeApi.getPokemonDetail(entry)
        if (request !== navigationRequest || revision !== detailsRevision || !dialog.open) return
        detailHistory.push(currentDetailPokemon)
        currentDetailPokemon = pokemon
        renderDetails(pokemon)
        dialog.scrollTop = 0
        closeDialog.focus()
    } catch (error) {
        if (request === navigationRequest && revision === detailsRevision && status) {
            status.textContent = 'Não foi possível abrir esta evolução. Tente novamente.'
        }
    }
}

let currentDetailPokemon = null

function renderEvolution(container, chain) {
    const build = (node, root = false) => {
        const item = makeElement('li', 'evolution-node')
        if (!root) {
            const methods = node.evolution_details.map(evolutionMethod)
            item.append(makeElement('p', 'evolution-method', '↓ ' + (methods.join(' ou ') || 'Evolução')))
        }
        const button = makeElement('button', 'evolution-button', readable(node.species.name))
        button.type = 'button'
        button.addEventListener('click', () => navigateToSpecies(node.species.url))
        item.append(button)
        if (node.evolves_to.length) {
            const branches = makeElement('ul', 'evolution-branches')
            node.evolves_to.forEach(child => branches.append(build(child)))
            item.append(branches)
        }
        return item
    }
    const tree = makeElement('ul', 'evolution-tree')
    tree.append(build(chain, true))
    container.append(tree)
}

function renderExtraDetails(pokemon, parent) {
    const revision = ++detailsRevision
    navigationRequest++
    currentDetailPokemon = pokemon
    if (detailHistory.length) {
        const back = makeElement('button', 'secondary-button back-detail', '← Voltar aos detalhes anteriores')
        back.type = 'button'
        back.addEventListener('click', () => {
            const previous = detailHistory.pop()
            if (!previous) return
            renderDetails(previous)
            dialog.scrollTop = 0
            closeDialog.focus()
        })
        parent.prepend(back)
    }
    const encounters = makeDetailSection('Onde encontrar', 'Locais e métodos registrados por versão.')
    const defenses = makeDetailSection('Defesas por tipo', 'Multiplicadores de dano na tabela atual de tipos, sem considerar habilidades ou itens.')
    const evolution = makeDetailSection('Linha evolutiva', 'Selecione uma espécie para abrir seus detalhes.')
    const navigationStatus = makeElement('p', 'section-note')
    navigationStatus.id = 'navigationStatus'
    navigationStatus.setAttribute('role', 'status')
    evolution.section.append(navigationStatus)
    parent.append(encounters.section, defenses.section, evolution.section)
    const speciesRequest = () => pokeApi.getSpecies(pokemon.speciesUrl || apiBase + '/pokemon-species/' + pokemon.number + '/')
    fillSection(encounters.content, revision, async () => {
        const [locations, species] = await Promise.all([
            pokeApi.getEncounters(pokemon.number), speciesRequest().catch(() => null)
        ])
        return { locations, species }
    }, (content, data) => renderEncounters(content, data.locations, data.species))
    fillSection(defenses.content, revision, () => Promise.all(pokemon.types.map(pokeApi.getType)), renderDefenses)
    fillSection(evolution.content, revision, async () => {
        const species = await speciesRequest()
        return pokeApi.getEvolution(species.evolution_chain.url)
    }, (content, data) => renderEvolution(content, data.chain))
}