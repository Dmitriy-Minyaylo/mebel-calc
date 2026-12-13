import Foundation

/// Все размеры в миллиметрах, цены в рублях.

public enum MaterialKind: String, Codable, CaseIterable, Sendable {
    case chipboard = "ДСП"
    case mdf = "МДФ"
    case hdf = "ХДФ"
    case other = "Другое"
}

/// Листовой материал, который вводится в заказе вместе с ценой.
public struct Material: Codable, Hashable, Identifiable, Sendable {
    public var id: UUID
    public var name: String
    public var kind: MaterialKind
    public var thickness: Double
    public var sheetLength: Double
    public var sheetWidth: Double
    public var pricePerSheet: Double
    /// Есть ли у материала текстура: тогда детали не поворачиваются при раскрое.
    public var hasGrain: Bool
    /// Цвет для эскиза и 3D, в формате #RRGGBB.
    public var colorHex: String

    public init(id: UUID = UUID(), name: String, kind: MaterialKind, thickness: Double,
                sheetLength: Double = 2800, sheetWidth: Double = 2070,
                pricePerSheet: Double, hasGrain: Bool = false, colorHex: String = "#E8E2D6") {
        self.id = id
        self.name = name
        self.kind = kind
        self.thickness = thickness
        self.sheetLength = sheetLength
        self.sheetWidth = sheetWidth
        self.pricePerSheet = pricePerSheet
        self.hasGrain = hasGrain
        self.colorHex = colorHex
    }
}

/// Кромка с ценой за погонный метр.
public struct EdgeBand: Codable, Hashable, Identifiable, Sendable {
    public var id: UUID
    public var name: String
    public var pricePerMeter: Double

    public init(id: UUID = UUID(), name: String, pricePerMeter: Double) {
        self.id = id
        self.name = name
        self.pricePerMeter = pricePerMeter
    }
}

/// Кромка по четырём сторонам детали: две длинные (L1, L2) и две короткие (W1, W2).
public struct PartEdges: Codable, Hashable, Sendable {
    public var length1: UUID?
    public var length2: UUID?
    public var width1: UUID?
    public var width2: UUID?

    public init(length1: UUID? = nil, length2: UUID? = nil, width1: UUID? = nil, width2: UUID? = nil) {
        self.length1 = length1
        self.length2 = length2
        self.width1 = width1
        self.width2 = width2
    }

    public static let none = PartEdges()

    public static func all(_ band: UUID?) -> PartEdges {
        PartEdges(length1: band, length2: band, width1: band, width2: band)
    }

    public static func frontLength(_ band: UUID?) -> PartEdges {
        PartEdges(length1: band)
    }
}

public enum PartRole: String, Codable, Sendable {
    case side = "Боковина"
    case top = "Крыша"
    case bottom = "Дно"
    case shelf = "Полка"
    case back = "Задняя стенка"
    case rail = "Планка"
    case plinth = "Цоколь"
    case door = "Фасад"
    case drawerFront = "Фасад ящика"
    case drawerBox = "Ящик"
    case other = "Деталь"
}

/// Деталь для раскроя. Длина идёт вдоль текстуры.
public struct Part: Codable, Hashable, Identifiable, Sendable {
    public var id: UUID
    public var name: String
    public var role: PartRole
    public var length: Double
    public var width: Double
    public var quantity: Int
    public var materialID: UUID
    public var edges: PartEdges

    public init(id: UUID = UUID(), name: String, role: PartRole = .other, length: Double, width: Double,
                quantity: Int = 1, materialID: UUID, edges: PartEdges = .none) {
        self.id = id
        self.name = name
        self.role = role
        self.length = length
        self.width = width
        self.quantity = quantity
        self.materialID = materialID
        self.edges = edges
    }

    /// Погонные метры кромки по типам кромки на все экземпляры детали.
    public func edgeMeters() -> [UUID: Double] {
        var result: [UUID: Double] = [:]
        let sides: [(UUID?, Double)] = [
            (edges.length1, length), (edges.length2, length),
            (edges.width1, width), (edges.width2, width)
        ]
        for (band, mm) in sides {
            guard let band else { continue }
            result[band, default: 0] += mm / 1000 * Double(quantity)
        }
        return result
    }
}

public enum HardwareKind: String, Codable, CaseIterable, Sendable {
    case hinge = "Петля"
    case drawerSlides = "Направляющие (пара)"
    case handle = "Ручка"
    case leg = "Опора"
    case shelfSupport = "Полкодержатель"
    case confirmat = "Конфирмат"
    case other = "Другое"
}

/// Строка фурнитуры в изделии.
public struct HardwareItem: Codable, Hashable, Identifiable, Sendable {
    public var id: UUID
    public var kind: HardwareKind
    public var name: String
    public var quantity: Int
    /// Цена за штуку. Если nil, берётся из прайса фурнитуры в заказе.
    public var unitPrice: Double?

    public init(id: UUID = UUID(), kind: HardwareKind, name: String? = nil, quantity: Int, unitPrice: Double? = nil) {
        self.id = id
        self.kind = kind
        self.name = name ?? kind.rawValue
        self.quantity = quantity
        self.unitPrice = unitPrice
    }
}

/// Изделие в заказе: либо из шаблона по габаритам, либо список деталей вручную.
public struct Product: Codable, Hashable, Identifiable, Sendable {
    public enum Source: Codable, Hashable, Sendable {
        case template(CabinetParams)
        case manual
    }

    public var id: UUID
    public var name: String
    public var source: Source
    /// Для шаблона: детали, сгенерированные шаблоном, с ручными правками конструктора.
    /// Для ручного ввода: детали, введённые вручную.
    public var parts: [Part]
    public var hardware: [HardwareItem]
    public var quantity: Int

    public init(id: UUID = UUID(), name: String, source: Source, parts: [Part] = [],
                hardware: [HardwareItem] = [], quantity: Int = 1) {
        self.id = id
        self.name = name
        self.source = source
        self.parts = parts
        self.hardware = hardware
        self.quantity = quantity
    }

    /// Изделие из шаблона: детали и фурнитура строятся по габаритам.
    public static func fromTemplate(name: String, params: CabinetParams, quantity: Int = 1) -> Product {
        let built = CabinetTemplate.build(params)
        return Product(name: name, source: .template(params), parts: built.parts,
                       hardware: built.hardware, quantity: quantity)
    }
}

public struct Customer: Codable, Hashable, Sendable {
    public var name: String
    public var phone: String
    public var address: String

    public init(name: String = "", phone: String = "", address: String = "") {
        self.name = name
        self.phone = phone
        self.address = address
    }
}

/// Заказ: клиент, материалы и цены, изделия, работа и наценка.
public struct Order: Codable, Hashable, Identifiable, Sendable {
    public var id: UUID
    public var number: String
    public var date: Date
    public var customer: Customer
    public var materials: [Material]
    public var edgeBands: [EdgeBand]
    /// Цены фурнитуры по видам, вводятся в заказе.
    public var hardwarePrices: [HardwareKind: Double]
    public var products: [Product]
    /// Стоимость работ (сборка, доставка, монтаж) одной суммой.
    public var laborCost: Double
    public var markupPercent: Double
    public var cutting: CuttingSettings

    public init(id: UUID = UUID(), number: String = "", date: Date = Date(), customer: Customer = Customer(),
                materials: [Material] = [], edgeBands: [EdgeBand] = [], hardwarePrices: [HardwareKind: Double] = [:],
                products: [Product] = [], laborCost: Double = 0, markupPercent: Double = 0,
                cutting: CuttingSettings = CuttingSettings()) {
        self.id = id
        self.number = number
        self.date = date
        self.customer = customer
        self.materials = materials
        self.edgeBands = edgeBands
        self.hardwarePrices = hardwarePrices
        self.products = products
        self.laborCost = laborCost
        self.markupPercent = markupPercent
        self.cutting = cutting
    }

    public func material(_ id: UUID) -> Material? { materials.first { $0.id == id } }
    public func edgeBand(_ id: UUID) -> EdgeBand? { edgeBands.first { $0.id == id } }

    /// Все детали заказа с учётом количества изделий.
    public var allParts: [Part] {
        products.flatMap { product in
            product.parts.map { part in
                var p = part
                p.quantity *= product.quantity
                p.name = "\(product.name): \(part.name)"
                return p
            }
        }
    }
}

public struct CuttingSettings: Codable, Hashable, Sendable {
    /// Ширина пропила.
    public var kerf: Double
    /// Обрезка по краю листа с каждой стороны.
    public var trim: Double
    /// Запас кромки, доля (0.1 = 10 %).
    public var edgeAllowance: Double

    public init(kerf: Double = 4, trim: Double = 10, edgeAllowance: Double = 0.1) {
        self.kerf = kerf
        self.trim = trim
        self.edgeAllowance = edgeAllowance
    }
}
