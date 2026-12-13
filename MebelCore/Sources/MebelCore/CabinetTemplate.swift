import Foundation

public enum CabinetKind: String, Codable, CaseIterable, Sendable {
    /// Шкаф: крыша и дно между боковинами, при цоколе дно приподнято.
    case wardrobe = "Шкаф"
    /// Тумба или нижний кухонный модуль: на опорах, сверху две планки под столешницу.
    case baseCabinet = "Тумба / нижний модуль"
    /// Верхний кухонный модуль: крыша и дно между боковинами.
    case wallCabinet = "Верхний модуль"
}

/// Параметры шаблона изделия. Габариты корпуса без опор.
public struct CabinetParams: Codable, Hashable, Sendable {
    public var kind: CabinetKind
    public var width: Double
    public var height: Double
    public var depth: Double
    public var shelves: Int
    public var doors: Int
    public var drawers: Int
    /// Высота цоколя для шкафа (0, если нет).
    public var plinthHeight: Double
    public var bodyMaterialID: UUID
    public var facadeMaterialID: UUID
    public var backMaterialID: UUID?
    public var bodyEdgeID: UUID?
    public var facadeEdgeID: UUID?

    public init(kind: CabinetKind, width: Double, height: Double, depth: Double,
                shelves: Int = 0, doors: Int = 0, drawers: Int = 0, plinthHeight: Double = 0,
                bodyMaterialID: UUID, facadeMaterialID: UUID, backMaterialID: UUID? = nil,
                bodyEdgeID: UUID? = nil, facadeEdgeID: UUID? = nil) {
        self.kind = kind
        self.width = width
        self.height = height
        self.depth = depth
        self.shelves = shelves
        self.doors = doors
        self.drawers = drawers
        self.plinthHeight = plinthHeight
        self.bodyMaterialID = bodyMaterialID
        self.facadeMaterialID = facadeMaterialID
        self.backMaterialID = backMaterialID
        self.bodyEdgeID = bodyEdgeID
        self.facadeEdgeID = facadeEdgeID
    }
}

/// Правила построения деталей и фурнитуры по шаблону.
/// Константы подобраны под типовую корпусную мебель, конструктор правит детали вручную.
public enum CabinetTemplate {
    public static let facadeOuterGap: Double = 2
    public static let facadeInnerGap: Double = 3
    public static let shelfBackOffset: Double = 20
    public static let railWidth: Double = 100
    public static let drawerFrontHeight: Double = 180
    public static let drawerBoxHeight: Double = 120
    public static let slideClearance: Double = 13

    public struct Result: Sendable {
        public var parts: [Part]
        public var hardware: [HardwareItem]
    }

    /// Толщина материала корпуса по умолчанию, если материал не найден.
    public static func build(_ p: CabinetParams, bodyThickness t: Double = 16) -> Result {
        var parts: [Part] = []
        var hw: [HardwareItem] = []
        let body = p.bodyMaterialID
        let edge = p.bodyEdgeID
        let innerWidth = p.width - 2 * t

        // Боковины на всю высоту.
        parts.append(Part(name: "Боковина", role: .side, length: p.height, width: p.depth,
                          quantity: 2, materialID: body, edges: .frontLength(edge)))

        switch p.kind {
        case .wardrobe, .wallCabinet:
            parts.append(Part(name: "Крыша", role: .top, length: innerWidth, width: p.depth,
                              materialID: body, edges: .frontLength(edge)))
            parts.append(Part(name: "Дно", role: .bottom, length: innerWidth, width: p.depth,
                              materialID: body, edges: .frontLength(edge)))
            if p.kind == .wardrobe && p.plinthHeight > 0 {
                parts.append(Part(name: "Цоколь", role: .plinth, length: innerWidth, width: p.plinthHeight,
                                  materialID: body, edges: .frontLength(edge)))
            }
        case .baseCabinet:
            parts.append(Part(name: "Дно", role: .bottom, length: innerWidth, width: p.depth,
                              materialID: body, edges: .frontLength(edge)))
            parts.append(Part(name: "Планка", role: .rail, length: innerWidth, width: railWidth,
                              quantity: 2, materialID: body, edges: .frontLength(edge)))
            hw.append(HardwareItem(kind: .leg, quantity: p.width > 800 ? 6 : 4))
        }

        if p.shelves > 0 {
            parts.append(Part(name: "Полка", role: .shelf, length: innerWidth - 2,
                              width: p.depth - shelfBackOffset, quantity: p.shelves,
                              materialID: body, edges: .frontLength(edge)))
            hw.append(HardwareItem(kind: .shelfSupport, quantity: p.shelves * 4))
        }

        if let back = p.backMaterialID {
            parts.append(Part(name: "Задняя стенка", role: .back, length: p.height - 4,
                              width: p.width - 4, materialID: back))
        }

        // Фасады: ящики снизу, двери над ними.
        let plinth = p.kind == .wardrobe ? p.plinthHeight : 0
        let facadeTotalHeight = p.height - plinth - 2 * facadeOuterGap
        let facadeWidthTotal = p.width - 2 * facadeOuterGap
        var drawersHeight: Double = 0

        if p.drawers > 0 {
            let allDrawers = p.doors == 0
            let frontHeight = allDrawers
                ? (facadeTotalHeight - facadeInnerGap * Double(p.drawers - 1)) / Double(p.drawers)
                : drawerFrontHeight
            drawersHeight = frontHeight * Double(p.drawers) + facadeInnerGap * Double(p.drawers)
            parts.append(Part(name: "Фасад ящика", role: .drawerFront, length: frontHeight.rounded(.down),
                              width: facadeWidthTotal, quantity: p.drawers,
                              materialID: p.facadeMaterialID, edges: .all(p.facadeEdgeID)))

            // Короб ящика: направляющие кратны 50 мм.
            let slideLength = max(250, ((p.depth - 30) / 50).rounded(.down) * 50)
            let boxOuterWidth = innerWidth - 2 * slideClearance
            parts.append(Part(name: "Ящик: бок", role: .drawerBox, length: slideLength, width: drawerBoxHeight,
                              quantity: 2 * p.drawers, materialID: body, edges: .frontLength(edge)))
            parts.append(Part(name: "Ящик: перед/зад", role: .drawerBox, length: boxOuterWidth - 2 * t,
                              width: drawerBoxHeight, quantity: 2 * p.drawers, materialID: body,
                              edges: .frontLength(edge)))
            if let back = p.backMaterialID {
                parts.append(Part(name: "Ящик: дно", role: .drawerBox, length: slideLength - 4,
                                  width: boxOuterWidth - 4, quantity: p.drawers, materialID: back))
            }
            hw.append(HardwareItem(kind: .drawerSlides, name: "Направляющие \(Int(slideLength)) мм (пара)",
                                   quantity: p.drawers))
        }

        if p.doors > 0 {
            let doorHeight = (facadeTotalHeight - drawersHeight).rounded(.down)
            let doorWidth = ((facadeWidthTotal - facadeInnerGap * Double(p.doors - 1)) / Double(p.doors)).rounded(.down)
            parts.append(Part(name: "Дверь", role: .door, length: doorHeight, width: doorWidth,
                              quantity: p.doors, materialID: p.facadeMaterialID, edges: .all(p.facadeEdgeID)))
            hw.append(HardwareItem(kind: .hinge, quantity: hingesPerDoor(height: doorHeight) * p.doors))
        }

        let handles = p.doors + p.drawers
        if handles > 0 {
            hw.append(HardwareItem(kind: .handle, quantity: handles))
        }

        // Конфирматы: по 4 на каждое соединение горизонтали с боковиной.
        let horizontals = parts.filter { [.top, .bottom, .rail, .plinth].contains($0.role) }
            .reduce(0) { $0 + $1.quantity }
        hw.append(HardwareItem(kind: .confirmat, quantity: horizontals * 4))

        return Result(parts: parts, hardware: hw)
    }

    /// Петли: до 900 мм две, до 1600 три, выше четыре.
    public static func hingesPerDoor(height: Double) -> Int {
        switch height {
        case ..<900: return 2
        case ..<1600: return 3
        default: return 4
        }
    }
}
