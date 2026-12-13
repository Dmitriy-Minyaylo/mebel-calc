import XCTest
@testable import MebelCore

final class MebelCoreTests: XCTestCase {
    let chip = Material(name: "ДСП 16 белый", kind: .chipboard, thickness: 16, pricePerSheet: 3500)
    let mdf = Material(name: "МДФ 18 крашеный", kind: .mdf, thickness: 18, pricePerSheet: 9000)
    let hdf = Material(name: "ХДФ 3 белый", kind: .hdf, thickness: 3, pricePerSheet: 900)
    let edge = EdgeBand(name: "ПВХ 0.8", pricePerMeter: 25)

    func wardrobeParams() -> CabinetParams {
        CabinetParams(kind: .wardrobe, width: 1000, height: 2200, depth: 580, shelves: 4, doors: 2,
                      plinthHeight: 70, bodyMaterialID: chip.id, facadeMaterialID: mdf.id,
                      backMaterialID: hdf.id, bodyEdgeID: edge.id)
    }

    func testWardrobePartsFromTemplate() {
        let r = CabinetTemplate.build(wardrobeParams())
        let side = r.parts.first { $0.role == .side }!
        XCTAssertEqual(side.length, 2200)
        XCTAssertEqual(side.width, 580)
        XCTAssertEqual(side.quantity, 2)
        let top = r.parts.first { $0.role == .top }!
        XCTAssertEqual(top.length, 968)
        let shelf = r.parts.first { $0.role == .shelf }!
        XCTAssertEqual(shelf.quantity, 4)
        XCTAssertEqual(shelf.width, 560)
        let door = r.parts.first { $0.role == .door }!
        XCTAssertEqual(door.quantity, 2)
        XCTAssertEqual(door.length, 2126)  // 2200 - 70 - 2*2
        XCTAssertEqual(door.width, 496)    // (996 - 3) / 2 вниз
        let hinges = r.hardware.first { $0.kind == .hinge }!
        XCTAssertEqual(hinges.quantity, 8)  // 4 петли на дверь выше 1600 мм
    }

    func testBaseCabinetWithDrawersOnly() {
        let p = CabinetParams(kind: .baseCabinet, width: 600, height: 720, depth: 560, drawers: 3,
                              bodyMaterialID: chip.id, facadeMaterialID: mdf.id, backMaterialID: hdf.id)
        let r = CabinetTemplate.build(p)
        XCTAssertNil(r.parts.first { $0.role == .door })
        XCTAssertNil(r.parts.first { $0.role == .top })
        XCTAssertEqual(r.parts.first { $0.role == .rail }?.quantity, 2)
        let fronts = r.parts.first { $0.role == .drawerFront }!
        XCTAssertEqual(fronts.quantity, 3)
        XCTAssertEqual(fronts.length, 236) // (716 - 6) / 3
        XCTAssertEqual(r.hardware.first { $0.kind == .drawerSlides }?.quantity, 3)
        XCTAssertEqual(r.hardware.first { $0.kind == .leg }?.quantity, 4)
    }

    func testCuttingPlacesEverythingWithoutOverlap() {
        let parts = CabinetTemplate.build(wardrobeParams()).parts.filter { $0.materialID == chip.id }
        let result = CuttingOptimizer.optimize(parts: parts, materials: [chip], settings: CuttingSettings())
        XCTAssertTrue(result.unplaced.isEmpty)
        let placed = result.sheets.flatMap(\.placements)
        XCTAssertEqual(placed.count, parts.reduce(0) { $0 + $1.quantity })
        for sheet in result.sheets {
            let ps = sheet.placements
            for p in ps {
                XCTAssertGreaterThanOrEqual(p.x, 10)
                XCTAssertGreaterThanOrEqual(p.y, 10)
                XCTAssertLessThanOrEqual(p.x + p.sizeX, sheet.sheetLength - 10 + 0.001)
                XCTAssertLessThanOrEqual(p.y + p.sizeY, sheet.sheetWidth - 10 + 0.001)
            }
            for i in ps.indices {
                for j in ps.indices where j > i {
                    let a = ps[i], b = ps[j]
                    let overlap = a.x < b.x + b.sizeX && b.x < a.x + a.sizeX &&
                                  a.y < b.y + b.sizeY && b.y < a.y + a.sizeY
                    XCTAssertFalse(overlap, "\(a.name) и \(b.name) пересекаются")
                }
            }
        }
    }

    func testGrainPreventsRotation() {
        var oak = chip
        oak.hasGrain = true
        let part = Part(name: "Длинная", length: 2700, width: 300, quantity: 5, materialID: oak.id)
        let r = CuttingOptimizer.optimize(parts: [part], materials: [oak], settings: CuttingSettings())
        XCTAssertTrue(r.sheets.flatMap(\.placements).allSatisfy { !$0.rotated })
        // Деталь длиннее листа по текстуре не влезает.
        let tooLong = Part(name: "Слишком длинная", length: 2900, width: 300, materialID: oak.id)
        let r2 = CuttingOptimizer.optimize(parts: [tooLong], materials: [oak], settings: CuttingSettings())
        XCTAssertEqual(r2.unplaced.count, 1)
    }

    func testEstimateTotals() {
        var order = Order(materials: [chip, mdf, hdf], edgeBands: [edge],
                          hardwarePrices: [.hinge: 150, .shelfSupport: 5, .handle: 300, .confirmat: 3],
                          laborCost: 5000, markupPercent: 30)
        order.products.append(order.templateProduct(name: "Шкаф в прихожую", params: wardrobeParams()))
        let e = order.estimate()
        XCTAssertTrue(e.warnings.isEmpty, e.warnings.joined(separator: "\n"))
        XCTAssertEqual(e.materials.first { $0.material.id == chip.id }?.sheets, 2)
        XCTAssertEqual(e.materials.first { $0.material.id == mdf.id }?.sheets, 1)
        XCTAssertEqual(e.hardware.first { $0.kind == .hinge }?.cost, 1200)
        let expected = (e.materialsCost + e.edgesCost + e.hardwareCost + 5000) * 1.3
        XCTAssertEqual(e.total, expected.rounded())
    }

    func testManualProductAndQuantity() {
        var order = Order(materials: [chip], edgeBands: [edge], hardwarePrices: [:])
        let parts = [Part(name: "Столешница", length: 1200, width: 600, materialID: chip.id, edges: .all(edge.id))]
        order.products.append(Product(name: "Стол", source: .manual, parts: parts,
                                      hardware: [HardwareItem(kind: .leg, quantity: 4, unitPrice: 200)],
                                      quantity: 2))
        let e = order.estimate()
        XCTAssertEqual(e.hardware.first?.quantity, 8)
        XCTAssertEqual(e.hardware.first?.cost, 1600)
        // Кромка: (1.2+1.2+0.6+0.6) м × 2 шт = 7.2 м, +10 % = 7.92 → 8.0 м
        XCTAssertEqual(e.edges.first?.meters ?? 0, 8.0, accuracy: 0.001)
    }

    func testCSVExport() {
        var order = Order(materials: [chip], edgeBands: [edge])
        order.products.append(Product(name: "Полка", source: .manual,
                                      parts: [Part(name: "Полка", length: 800, width: 250, quantity: 3,
                                                   materialID: chip.id, edges: .frontLength(edge.id))]))
        let csv = PartsCSVExporter.csv(order: order)
        XCTAssertTrue(csv.contains("Полка: Полка;ДСП 16 белый;16;800;250;3;нет;ПВХ 0.8;;;"))
    }

    func testOrderCodableRoundTrip() throws {
        var order = Order(number: "42", materials: [chip, mdf, hdf], edgeBands: [edge],
                          hardwarePrices: [.hinge: 150])
        order.products.append(order.templateProduct(name: "Шкаф", params: wardrobeParams()))
        let data = try JSONEncoder().encode(order)
        let back = try JSONDecoder().decode(Order.self, from: data)
        XCTAssertEqual(back, order)
    }
}
