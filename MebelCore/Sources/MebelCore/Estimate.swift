import Foundation

public struct MaterialLine: Sendable, Hashable {
    public var material: Material
    public var sheets: Int
    public var wastePercent: Double
    public var cost: Double
}

public struct EdgeLine: Sendable, Hashable {
    public var edgeBand: EdgeBand
    /// Метры с запасом.
    public var meters: Double
    public var cost: Double
}

public struct HardwareLine: Sendable, Hashable {
    public var name: String
    public var kind: HardwareKind
    public var quantity: Int
    public var unitPrice: Double
    public var cost: Double { Double(quantity) * unitPrice }
}

/// Смета заказа: материалы, кромка, фурнитура, работа, наценка, итог.
public struct Estimate: Sendable {
    public var cutting: CuttingResult
    public var materials: [MaterialLine]
    public var edges: [EdgeLine]
    public var hardware: [HardwareLine]
    public var laborCost: Double
    public var markupPercent: Double

    public var materialsCost: Double { materials.reduce(0) { $0 + $1.cost } }
    public var edgesCost: Double { edges.reduce(0) { $0 + $1.cost } }
    public var hardwareCost: Double { hardware.reduce(0) { $0 + $1.cost } }
    /// Себестоимость: материалы, кромка, фурнитура и работа.
    public var costPrice: Double { materialsCost + edgesCost + hardwareCost + laborCost }
    public var markupAmount: Double { costPrice * markupPercent / 100 }
    /// Цена для клиента.
    public var total: Double { (costPrice + markupAmount).rounded() }

    /// Предупреждения для конструктора: детали без материала, не влезающие на лист, фурнитура без цены.
    public var warnings: [String] {
        var w: [String] = []
        for p in cutting.missingMaterial { w.append("Нет материала для детали «\(p.name)»") }
        for p in cutting.unplaced { w.append("Деталь «\(p.name)» \(Int(p.length))×\(Int(p.width)) не помещается на лист") }
        for h in hardware where h.unitPrice == 0 { w.append("Не указана цена: \(h.name)") }
        return w
    }
}

public extension Order {
    /// Изделие из шаблона с учётом толщины выбранного материала корпуса.
    func templateProduct(name: String, params: CabinetParams, quantity: Int = 1) -> Product {
        let t = material(params.bodyMaterialID)?.thickness ?? 16
        let built = CabinetTemplate.build(params, bodyThickness: t)
        return Product(name: name, source: .template(params), parts: built.parts,
                       hardware: built.hardware, quantity: quantity)
    }

    /// Пересобирает детали изделия из шаблона после изменения габаритов.
    mutating func rebuildTemplate(productID: UUID) {
        guard let i = products.firstIndex(where: { $0.id == productID }),
              case .template(let params) = products[i].source else { return }
        let rebuilt = templateProduct(name: products[i].name, params: params, quantity: products[i].quantity)
        products[i].parts = rebuilt.parts
        products[i].hardware = rebuilt.hardware
    }

    func estimate() -> Estimate {
        let parts = allParts
        let cut = CuttingOptimizer.optimize(parts: parts, materials: materials, settings: cutting)

        let materialLines: [MaterialLine] = materials.compactMap { m in
            let sheets = cut.sheets(for: m.id)
            guard !sheets.isEmpty else { return nil }
            let used = sheets.reduce(0) { $0 + $1.usedArea }
            let total = sheets.reduce(0) { $0 + $1.sheetArea }
            return MaterialLine(material: m, sheets: sheets.count,
                                wastePercent: total > 0 ? (1 - used / total) * 100 : 0,
                                cost: Double(sheets.count) * m.pricePerSheet)
        }

        var meters: [UUID: Double] = [:]
        for p in parts { meters.merge(p.edgeMeters(), uniquingKeysWith: +) }
        let edgeLines: [EdgeLine] = edgeBands.compactMap { band in
            guard let m = meters[band.id], m > 0 else { return nil }
            let withAllowance = (m * (1 + cutting.edgeAllowance) * 10).rounded(.up) / 10
            return EdgeLine(edgeBand: band, meters: withAllowance, cost: withAllowance * band.pricePerMeter)
        }

        // Фурнитура суммируется по названию и цене.
        var hwOrder: [String] = []
        var hwMap: [String: HardwareLine] = [:]
        for product in products {
            for item in product.hardware {
                let price = item.unitPrice ?? hardwarePrices[item.kind] ?? 0
                let key = "\(item.name)|\(price)"
                if hwMap[key] == nil {
                    hwOrder.append(key)
                    hwMap[key] = HardwareLine(name: item.name, kind: item.kind, quantity: 0, unitPrice: price)
                }
                hwMap[key]!.quantity += item.quantity * product.quantity
            }
        }

        return Estimate(cutting: cut, materials: materialLines, edges: edgeLines,
                        hardware: hwOrder.compactMap { hwMap[$0] }, laborCost: laborCost,
                        markupPercent: markupPercent)
    }
}
