import { google } from "@ai-sdk/google";
import { generateObject } from "ai";
import { z } from "zod";

const simpleSchema =z.array(z.object({
	name: z.string(),
		price: z.number(),
		brand: z.string(),
	})
);
const getAllProducts = async () => {
	// Read the image file and convert to base64
	for (let i = 58; i <= 76; i++) {
		const imageFile = Bun.file(`./vit-images/${i}.jpg`);
		const imageArrayBuffer = await imageFile.arrayBuffer();
		const imageBase64 = Buffer.from(imageArrayBuffer).toString("base64");
		// Format as data URL (required by AI SDK)
		const imageDataUrl = `data:${imageFile.type || "image/jpeg"};base64,${imageBase64}`;
        try {
		const result = await generateObject({
			model: google("gemini-2.5-flash-lite"),
			schema: simpleSchema,
			messages: [
				{
					role: "user",
					content: [
						{
							type: "text",
							text: "Extract get the full detailed name of the product name like microingredients vitamin d3 10000 iu + k2 mk-7 200 mcg, 600 softgels, price, and brand from the following image the price is placed on top of the product like 100k it means 100000 tugrug there are many products in one image so you need to extract all of them",
						},
						{
							type: "image",
							image: imageDataUrl,
						},
					],
				},
			],
		});
        
			console.log(result.object);
			Bun.write(`products/${i}.json`, JSON.stringify(result.object, null, 2));
		} catch (error) {
			console.error(`Error processing product ${i}:`, error);
			continue;
		}
	}
};
getAllProducts();
